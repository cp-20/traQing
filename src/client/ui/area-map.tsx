import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatChange, formatCount } from '@/shared/format';
import { isRankingKind } from '@/shared/kinds';
import { hasPrevious } from '@/shared/period';
import { filterParams } from '@/shared/queries';
import type { Box, Compared, MapKind, MapNode, MapView, Placed } from '@/shared/types';
import { useApp, useHref } from '../lib/app-context';
import { channelPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { usePointed } from '../lib/use-pointed';
import { useSearchState } from '../lib/use-search-state';
import { useZoom } from '../lib/use-zoom';
import { Crumbs, FigureHeader, useZoomLink } from './figure';
import { Empty, Load } from './load';
import { ShortenedPath } from './path';
import { Change } from './ranking';
import { Tip, WhilePointed } from './tip';

const placeStyle = ({ wide, narrow }: Placed<Box>) => ({
  '--wx': `${wide[0]}%`,
  '--wy': `${wide[1]}%`,
  '--ww': `${wide[2]}%`,
  '--wh': `${wide[3]}%`,
  '--nx': `${narrow[0]}%`,
  '--ny': `${narrow[1]}%`,
  '--nw': `${narrow[2]}%`,
  '--nh': `${narrow[3]}%`,
});

// 増減の大きさを、色の濃さ (0〜1) にする。4倍か4分の1で最も濃くなる。
const heatOf = ({ count, previous }: Compared) =>
  previous === null ? 0 : Math.min(1, Math.abs(Math.log2((count + 1) / (previous + 1))) / 2);

// 塗るマスのうち、いちばん多い件数。
const largest = (nodes: MapNode[]): number =>
  Math.max(0, ...nodes.map((node) => (node.nodes ? largest(node.nodes) : node.rest ? 0 : node.count)));

const directionOf = ({ count, previous }: Compared) => formatChange(count, previous ?? 0).direction;

// 小さいものは1マスにまとめ、いくつあるかを出す。
const labelOf = (node: MapNode) =>
  node.rest ? `${node.path && `#${node.path}`} +${formatCount(node.rest)}`.trim() : `#${node.path}`;

// 入れ子の中のマスは割合だけでは場所が決まらないので、描いてから測る。
const MapTip = ({ at, node }: { at: number; node: MapNode }) => {
  const anchor = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState({ x: 0, top: 0 });
  useLayoutEffect(() => {
    const stage = anchor.current?.parentElement;
    const base = stage?.getBoundingClientRect();
    const target = stage?.querySelector(`[data-at="${at}"]`)?.getBoundingClientRect();
    if (base && target) {
      setPlace({ x: (target.left + target.width / 2 - base.left) / base.width, top: target.top - base.top });
    }
  }, [at, node]);
  return (
    <>
      <span ref={anchor} hidden />
      <Tip x={place.x} top={`${place.top}px`}>
        <span>{labelOf(node)}</span>
        <strong>{formatCount(node.count)}</strong>
        <Change count={node.count} previous={node.previous} />
      </Tip>
    </>
  );
};

const Cells = ({ map }: { map: MapView }) => {
  const href = useHref();
  const zoom = useZoomLink();
  const { pointed, listeners } = usePointed();
  const root = useZoom<HTMLDivElement>(map.path ?? '', map);
  const items: MapNode[] = [];
  // 比べる前の期間がないときは、件数の多さを濃さで表す。
  const most = map.previous === null ? largest(map.nodes) : 0;
  const colorOf = (node: MapNode) => {
    if (node.rest) return { heat: 0 };
    if (most > 0) return { direction: 'none', heat: Math.sqrt(node.count / most) };
    return { direction: directionOf(node), heat: heatOf(node) };
  };

  const draw = (nodes: MapNode[], parent: string): ComponentChildren =>
    nodes.map((node) => {
      const index = items.push(node) - 1;
      if (node.nodes) {
        return (
          <section
            key={`in ${node.path}`}
            class="map-group"
            data-at={index}
            data-path={node.path}
            style={placeStyle(node)}
          >
            <a class="map-label" {...zoom(node.path)}>
              <span>
                <ShortenedPath path={node.path} short={node.short} under={parent} />
              </span>
              <Change count={node.count} previous={node.previous} />
            </a>
            <div class="map-cells">{draw(node.nodes, node.path)}</div>
          </section>
        );
      }
      const Tag = node.rest && node.path === (map.path ?? '') ? 'div' : 'a';
      // 区画の見出しと同じ名前は、マスには書かない。
      const own = !node.rest && node.path === parent && parent !== map.path;
      const { direction, heat } = colorOf(node);
      return (
        <Tag
          key={node.rest ? 'rest' : node.path}
          class="map-cell"
          data-at={index}
          data-own={own || undefined}
          data-direction={direction}
          style={{ ...placeStyle(node), '--heat': heat.toFixed(2) }}
          aria-label={`${labelOf(node)} ${formatCount(node.count)}`}
          {...(node.rest ? Tag === 'a' && zoom(node.path) : { href: href(channelPath(node.path)) })}
        >
          <span aria-hidden="true">
            {node.rest ? (
              <b>+{formatCount(node.rest)}</b>
            ) : (
              !own && (
                <b>
                  <ShortenedPath path={node.path} short={node.short} under={parent} />
                </b>
              )
            )}
            <small>{formatCount(node.count)}</small>
          </span>
        </Tag>
      );
    });
  const drawn = draw(map.nodes, map.path ?? '');

  return (
    <div class="map-stage" {...listeners}>
      <div class="map-view">
        <div ref={root} class="map-roots">
          {drawn}
        </div>
      </div>
      <WhilePointed by={pointed}>
        {(at) => {
          const node = items[at];
          return node && <MapTip at={at} node={node} />;
        }}
      </WhilePointed>
    </div>
  );
};

// 見ているチャンネルまでの道のり。
export const ChannelPlace = ({ path }: { path: string | null | undefined }) => (
  <Crumbs icon="hash" whole="すべてのチャンネル" path={path} pageOf={channelPath} />
);

// 件数に比例する広さで敷き詰め、階層は入れ子にする。色は前の期間からの増減、比べられないときは件数を表す。
export const AreaMap = ({ kind }: { kind: MapKind }) => {
  const { filter } = useApp();
  const under = useSearchState().search.get('in') ?? undefined;
  const query = useQuery('map', { ...filterParams(filter), kind, under });
  const { data } = query;
  return (
    <div class="panel area-map">
      <FigureHeader place={<ChannelPlace path={data ? data.path : under} />} value={data}>
        {isRankingKind(kind) && hasPrevious(filter.period) && (
          <span class="figure-legend">
            減った
            <i />
            増えた
          </span>
        )}
      </FigureHeader>
      <Load query={query} skeleton={<div class="map-roots bone" />}>
        {(map) => (map.nodes.length === 0 ? <Empty /> : <Cells map={map} />)}
      </Load>
    </div>
  );
};
