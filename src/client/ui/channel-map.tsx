import { Text } from './label';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatChange, formatCount } from '@/shared/format';
import type { ChannelMap, Compared, MapNode } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { channelPath } from '../lib/paths';
import type { Query } from '../lib/query';
import { usePointed } from '../lib/use-pointed';
import { useSearchState } from '../lib/use-search-state';
import { useZoom } from '../lib/use-zoom';
import { RollingCount } from './count';
import { placeStyle } from './crowd';
import { Icon } from './icon';
import { Empty, Load } from './load';
import { ShortenedPath } from './path';
import { Change } from './ranking';
import { Tip, WhilePointed } from './tip';

// 増減の大きさを、色の濃さ (0〜1) にする。4倍か4分の1で最も濃くなる。
const heatOf = ({ count, previous }: Compared) =>
  previous === null ? 0 : Math.min(1, Math.abs(Math.log2((count + 1) / (previous + 1))) / 2);

// 塗るマスのうち、いちばん多い件数。
const largest = (nodes: MapNode[]): number =>
  Math.max(0, ...nodes.map((node) => (node.nodes ? largest(node.nodes) : node.rest ? 0 : node.count)));

const directionOf = ({ count, previous }: Compared) => formatChange(count, previous ?? 0).direction;

// 小さいチャンネルは1マスにまとめ、いくつあるかを出す。
const nameOf = ({ path, rest }: MapNode) => (rest ? `#${path} +${formatCount(rest)}` : `#${path}`);

// 見ている階層を変えるリンク。押しても、読んでいる位置は動かさない。
const useZoomLink = () => {
  const { link } = useSearchState();
  return (path: string | undefined) => ({ href: link({ in: path, page: undefined }), 'data-keep-scroll': '' });
};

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
        <span>{nameOf(node)}</span>
        <strong>{formatCount(node.count)}</strong>
        <Change count={node.count} previous={node.previous} />
      </Tip>
    </>
  );
};

const Cells = ({ map }: { map: ChannelMap }) => {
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
          aria-label={`${nameOf(node)} ${formatCount(node.count)}`}
          {...(node.rest ? Tag === 'a' && zoom(node.path) : { href: href(channelPath(node.path)) })}
        >
          <span aria-hidden="true">
            {!own && (
              <b>
                {node.rest ? (
                  `+${formatCount(node.rest)}`
                ) : (
                  <ShortenedPath path={node.path} short={node.short} under={parent} />
                )}
              </b>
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

// 見ている階層までの道のり。
export const Crumbs = ({ path }: { path: string | null }) => {
  const href = useHref();
  const zoom = useZoomLink();
  const names = path?.split('/') ?? [];
  if (!path) {
    return (
      <span class="map-name">
        <Icon name="hash" />
        <Text>すべてのチャンネル</Text>
      </span>
    );
  }
  return (
    <nav class="crumbs" aria-label="階層">
      <a class="button" title="すべてのチャンネル" aria-label="すべてのチャンネル" {...zoom(undefined)}>
        <Icon name="hash" />
      </a>
      {names.slice(0, -1).map((name, index) => (
        <a key={index} class="button" {...zoom(names.slice(0, index + 1).join('/'))}>
          <Text>{name}</Text>
        </a>
      ))}
      <a class="button" aria-current="true" title={`#${path}`} href={href(channelPath(path))}>
        <Text>{names.at(-1)}</Text>
        <Icon name="right" size={16} />
      </a>
    </nav>
  );
};

type ViewProps = { query: Query<ChannelMap>; under?: string; compared: boolean };

// チャンネルの階層を、件数に比例する広さで入れ子に敷き詰める。色は前の期間からの増減、比べられないときは件数を表す。
export const ChannelMapView = ({ query, under, compared }: ViewProps) => {
  const { data } = query;
  return (
    <div class="panel channel-map">
      <header class="map-path">
        <Crumbs path={data ? data.path : (under ?? null)} />
        <strong>
          {data ? <RollingCount value={data.count} /> : <span class="bone" style={{ width: 80, height: 18 }} />}件
        </strong>
        {data && <Change count={data.count} previous={data.previous} />}
        {compared && (
          <span class="map-legend">
            減った
            <i />
            増えた
          </span>
        )}
      </header>
      <Load query={query} skeleton={<div class="map-roots bone" />}>
        {(map) => (map.nodes.length === 0 ? <Empty /> : <Cells map={map} />)}
      </Load>
    </div>
  );
};
