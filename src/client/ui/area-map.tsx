import { Text } from './label';
import type { ComponentChildren, VNode } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatChange, formatCount } from '@/shared/format';
import type { MapType } from '@/shared/kinds';
import type { Compared, MapNode, MapView, Placed } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { channelPath, groupPath, stampPath, userPath } from '../lib/paths';
import type { Query } from '../lib/query';
import { usePointed } from '../lib/use-pointed';
import { useSearchState } from '../lib/use-search-state';
import { useZoom } from '../lib/use-zoom';
import { RollingCount } from './count';
import { Icon, type IconName } from './icon';
import { Avatar, Stamp } from './image';
import { Empty, Load } from './load';
import { ShortenedPath } from './path';
import { Change } from './ranking';
import { Tip, WhilePointed } from './tip';

type Look = {
  icon: IconName;
  // 全体を見ているときの名前。
  whole: string;
  nameOf: (node: MapNode) => string;
  pathOf: (node: MapNode) => string;
  // 見ている階層そのものの画面。
  pageOf: (path: string) => string | undefined;
};

const looks: Record<MapType, Look> = {
  channel: {
    icon: 'hash',
    whole: 'すべてのチャンネル',
    nameOf: ({ path }) => `#${path}`,
    pathOf: ({ path }) => channelPath(path),
    pageOf: channelPath,
  },
  user: {
    icon: 'users',
    whole: 'すべてのユーザー',
    nameOf: ({ user, path }) => user?.displayName ?? path,
    pathOf: ({ user }) => userPath(user?.name ?? ''),
    pageOf: (path) => (path.startsWith('@') ? groupPath(path.slice(1)) : undefined),
  },
  stamp: {
    icon: 'smile',
    whole: 'よく使われるスタンプ',
    nameOf: ({ path }) => `:${path}:`,
    pathOf: ({ path }) => stampPath(path),
    pageOf: () => undefined,
  },
};

const placeStyle = ({ wide, narrow }: Placed) => ({
  '--wx': `${wide[0]}%`,
  '--wy': `${wide[1]}%`,
  '--ww': `${wide[2]}%`,
  '--wh': `${wide[3]}%`,
  '--nx': `${narrow[0]}%`,
  '--ny': `${narrow[1]}%`,
  '--nw': `${narrow[2]}%`,
  '--nh': `${narrow[3]}%`,
});

// パネルの内側の最大の幅と高さ。マスに描く画像の大きさを選ぶのに使う。
const fullSize = { width: 1290, height: 645 };

// 増減の大きさを、色の濃さ (0〜1) にする。4倍か4分の1で最も濃くなる。
const heatOf = ({ count, previous }: Compared) =>
  previous === null ? 0 : Math.min(1, Math.abs(Math.log2((count + 1) / (previous + 1))) / 2);

// 塗るマスのうち、いちばん多い件数。
const largest = (nodes: MapNode[]): number =>
  Math.max(0, ...nodes.map((node) => (node.nodes ? largest(node.nodes) : node.rest ? 0 : node.count)));

const directionOf = ({ count, previous }: Compared) => formatChange(count, previous ?? 0).direction;

// 小さいものは1マスにまとめ、いくつあるかを出す。
const labelOf = (look: Look, node: MapNode) =>
  node.rest ? `${node.path && look.nameOf(node)} +${formatCount(node.rest)}`.trim() : look.nameOf(node);

// 見ている階層を変えるリンク。押しても、読んでいる位置は動かさない。
const useZoomLink = () => {
  const { link } = useSearchState();
  return (path: string | undefined) => ({ href: link({ in: path, page: undefined }), 'data-keep-scroll': '' });
};

// 入れ子の中のマスは割合だけでは場所が決まらないので、描いてから測る。
const MapTip = ({ at, node, look }: { at: number; node: MapNode; look: Look }) => {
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
        <span>{labelOf(look, node)}</span>
        <strong>{formatCount(node.count)}</strong>
        <Change count={node.count} previous={node.previous} />
      </Tip>
    </>
  );
};

// マスの中身。顔とスタンプは絵で描き、広いマスにだけ名前と件数を添える。
const Content = ({ node, size, name }: { node: MapNode; size: { width: number; height: number }; name?: VNode }) => (
  <>
    {node.user && <Avatar user={node.user} size={Math.round(Math.max(size.width, size.height))} />}
    <span aria-hidden="true">
      {node.stamp && <Stamp stamp={node.stamp} size={Math.round(Math.min(size.width, size.height) * 0.75)} />}
      {name && <b>{name}</b>}
      <small>{formatCount(node.count)}</small>
    </span>
  </>
);

const Cells = ({ map, type }: { map: MapView; type: MapType }) => {
  const href = useHref();
  const zoom = useZoomLink();
  const { pointed, listeners } = usePointed();
  const root = useZoom<HTMLDivElement>(map.path ?? '', map);
  const look = looks[type];
  const items: MapNode[] = [];
  // 比べる前の期間がないときは、件数の多さを濃さで表す。
  const most = map.previous === null ? largest(map.nodes) : 0;
  const colorOf = (node: MapNode) => {
    if (node.rest || node.user) return { heat: 0 };
    if (most > 0) return { direction: 'none', heat: Math.sqrt(node.count / most) };
    return { direction: directionOf(node), heat: heatOf(node) };
  };

  const draw = (nodes: MapNode[], parent: string, outer: typeof fullSize): ComponentChildren =>
    nodes.map((node) => {
      const index = items.push(node) - 1;
      const size = { width: (outer.width * node.wide[2]) / 100, height: (outer.height * node.wide[3]) / 100 };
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
                {type === 'channel' ? <ShortenedPath path={node.path} short={node.short} under={parent} /> : node.path}
              </span>
              <Change count={node.count} previous={node.previous} />
            </a>
            <div class="map-cells">{draw(node.nodes, node.path, size)}</div>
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
          data-picture={node.user ? 'user' : node.stamp && 'stamp'}
          data-direction={direction}
          style={{ ...placeStyle(node), '--heat': heat.toFixed(2) }}
          aria-label={`${labelOf(look, node)} ${formatCount(node.count)}`}
          {...(node.rest ? Tag === 'a' && zoom(node.path) : { href: href(look.pathOf(node)) })}
        >
          <Content
            node={node}
            size={size}
            name={
              own ? undefined : node.rest ? (
                <>+{formatCount(node.rest)}</>
              ) : type === 'channel' ? (
                <ShortenedPath path={node.path} short={node.short} under={parent} />
              ) : (
                <>{node.user?.displayName ?? node.path}</>
              )
            }
          />
        </Tag>
      );
    });
  const drawn = draw(map.nodes, map.path ?? '', fullSize);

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
          return node && <MapTip at={at} node={node} look={look} />;
        }}
      </WhilePointed>
    </div>
  );
};

// 見ている階層までの道のり。
export const Crumbs = ({ type, path }: { type: MapType; path: string | null }) => {
  const href = useHref();
  const zoom = useZoomLink();
  const { icon, whole, pageOf } = looks[type];
  const names = path?.split('/') ?? [];
  if (!path) {
    return (
      <span class="map-name">
        <Icon name={icon} />
        <Text>{whole}</Text>
      </span>
    );
  }
  const page = pageOf(path);
  const last = <Text>{names.at(-1)}</Text>;
  return (
    <nav class="crumbs" aria-label="階層">
      <a class="button" title={whole} aria-label={whole} {...zoom(undefined)}>
        <Icon name={icon} />
      </a>
      {names.slice(0, -1).map((name, index) => (
        <a key={index} class="button" {...zoom(names.slice(0, index + 1).join('/'))}>
          <Text>{name}</Text>
        </a>
      ))}
      {page ? (
        <a class="button" aria-current="true" title={type === 'channel' ? `#${path}` : undefined} href={href(page)}>
          {last}
          <Icon name="right" size={16} />
        </a>
      ) : (
        <span class="button" aria-current="true">
          {last}
        </span>
      )}
    </nav>
  );
};

type ViewProps = { type: MapType; query: Query<MapView>; under?: string; compared: boolean };

// 件数に比例する広さで敷き詰め、階層は入れ子にする。
// 色は前の期間からの増減、比べられないときは件数を表す。顔の上には色を重ねず、学年の増減だけを出す。
export const AreaMap = ({ type, query, under, compared }: ViewProps) => {
  const { data } = query;
  return (
    <div class="panel area-map">
      <header class="map-path">
        <Crumbs type={type} path={data ? data.path : (under ?? null)} />
        <strong>
          {data ? <RollingCount value={data.count} /> : <span class="bone" style={{ width: 80, height: 18 }} />}件
        </strong>
        {data && <Change count={data.count} previous={data.previous} />}
        {compared && type !== 'user' && (
          <span class="map-legend">
            減った
            <i />
            増えた
          </span>
        )}
      </header>
      <Load query={query} skeleton={<div class="map-roots bone" />}>
        {(map) => (map.nodes.length === 0 ? <Empty /> : <Cells map={map} type={type} />)}
      </Load>
    </div>
  );
};
