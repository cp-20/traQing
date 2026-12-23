import { defaultFilter } from '@/shared/filter';
import { isRankingKind, tagPattern, targetTypes } from '@/shared/kinds';
import { bucketStarts, type Period, parsePeriod, type Range, resolvePeriod } from '@/shared/period';
import { filterParams, type Params, type QueryName, queryKey, type Result, type ScopeParams } from '@/shared/queries';
import type { RatioRow, RecapComparison, RecapTotals, RecapView } from '@/shared/recap';
import { civil, DAY, dayFrom, dayOf, HOUR, startOfDay } from '@/shared/time';
import type {
  Block,
  Spot,
  BirthsView,
  ActivityView,
  Box,
  Compared,
  CrowdKind,
  CrowdView,
  CurrentKind,
  Gathering,
  DesksView,
  GatheringsView,
  Lifetime,
  LifetimeView,
  MapKind,
  MapNode,
  MapView,
  MessageView,
  PeopleView,
  PostRow,
  PostsView,
  Ranking,
  RankingKind,
  RankingRow,
  RawView,
  SearchHit,
  Target,
  TrendView,
  UserRef,
} from '@/shared/types';
import { listMetrics, metricLabels, type MetricSort } from './db/metrics';
import { Cache } from './cache';
import { stampMeans, yearActivity } from './db/recap';
import { queryRaw } from './db/raw';
import { countCurrent, taggedUsers, userTags } from './db/relations';
import {
  type Counts,
  countBy,
  overview,
  postSeries,
  type Scope,
  type Span,
  type SeriesSpan,
  sparklines,
  splitMonths,
  stampSeries,
  stampTrend,
  topPeople,
  topPosts,
  totals,
} from './db/stats';
import { arrangeBalloons } from './balloons';
import { arrangeCrowd } from './crowd';
import { arrangeDesks, deskWidths, hallsOf, seats, setDesk } from './desks';
import { grounds, mapAspects, mapWidths, nest, pile } from './layout';
import { standouts } from './standout';
import { cached, dataState } from './state';
import { channelRef, type Directory, getDirectory, groupRef } from './traq/directory';
import { traq } from './traq/client';
import { getLink } from './traq/links';
import { getMessageView } from './traq/messages';

export class NotFound extends Error {}

export type Context = { token: string; me: UserRef };

type Resolved = { range: Range; bots: boolean; scope: Scope; members?: Set<string> };

const scopeKey = (scope: Scope) =>
  Object.entries(scope)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${value}`)
    .join('&');

const find = <T>(value: T | undefined): T => {
  if (value === undefined) throw new NotFound();
  return value;
};

// 名前で指定された対象をIDにする。Bot自身を見るときは、除く設定でもBotを含めて数える。
const resolve = async (params: { period: string; bots: boolean } & ScopeParams): Promise<Resolved> => {
  const names = await getDirectory();
  const user = (name?: string) => (name === undefined ? undefined : find(names.userByName(name)));
  const people = { user: user(params.user), giver: user(params.giver), receiver: user(params.receiver) };
  const scope: Scope = {
    user: people.user?.id,
    giver: people.giver?.id,
    receiver: people.receiver?.id,
    channel: params.channel === undefined ? undefined : find(names.channelByPath(params.channel)).id,
    stamp: params.stamp === undefined ? undefined : find(names.stampByName(params.stamp)).id,
  };
  const group = params.group === undefined ? undefined : find(names.groupByName(params.group));
  return {
    range: resolvePeriod((parsePeriod(params.period) ?? defaultFilter.period) as Period, dataState()),
    bots: params.bots || Object.values(people).some((person) => person?.bot),
    scope,
    members: group && new Set(group.members.map((member) => member.id)),
  };
};

const counts = (kind: RankingKind, span: Span, bots: boolean, scope: Scope = {}): Promise<Counts> =>
  cached(`counts:${kind}:${span.start}-${span.end}:${bots}:${scopeKey(scope)}`, () => countBy(kind, span, bots, scope));

const target = (type: Target['type'], id: string, names: Directory): Target => {
  if (type === 'user') return { type, id, ref: names.users.get(id) ?? null };
  if (type === 'channel') {
    return { type, id, ref: channelRef(names.channels.get(id)) };
  }
  if (type === 'stamp') {
    const stamp = names.stamps.get(id);
    return { type, id, ref: stamp ? { id, name: stamp.name } : null };
  }
  if (type === 'group') {
    const group = names.groups.get(id);
    return { type, id, ref: group ? groupRef(group) : null };
  }
  return { type: 'tag', id, ref: { name: id } };
};

const previousCounts = new WeakMap<Counts, Map<string, number>>();
const lookup = (source: Counts) => {
  let map = previousCounts.get(source);
  if (!map) {
    map = new Map(source.keys.map((key, index) => [key, source.counts[index] ?? 0]));
    previousCounts.set(source, map);
  }
  return map;
};

const only = (source: Counts, keep: (key: string) => boolean): Counts => {
  const result: Counts = { keys: [], counts: [], chars: [], total: 0 };
  source.keys.forEach((key, index) => {
    if (!keep(key)) return;
    const count = source.counts[index] ?? 0;
    result.keys.push(key);
    result.counts.push(count);
    result.total += count;
  });
  return result;
};

type Page = { limit?: number; offset?: number };
const pageOf = ({ limit = 10, offset = 0 }: Page) => ({ from: offset, to: offset + Math.min(limit, 100) });

const toRanking = (
  type: Target['type'],
  source: Counts,
  before: Counts | null,
  page: Page,
  names: Directory,
): Ranking => {
  const { from, to } = pageOf(page);
  const previous = before && lookup(before);
  return {
    rows: source.keys.slice(from, to).map((id, index): RankingRow => ({
      target: target(type, id, names),
      rank: from + index + 1,
      count: source.counts[from + index] ?? 0,
      previous: previous ? (previous.get(id) ?? 0) : null,
    })),
    size: source.keys.length,
    total: source.total,
    rising: false,
    max: source.counts[0] ?? 0,
  };
};

const reorder = (source: Counts, order: { key: string; count: number }[]): Counts => ({
  keys: order.map(({ key }) => key),
  counts: order.map(({ count }) => count),
  chars: [],
  total: source.total,
});

// 前の期間から増えた件数の多い順。増えていないものは含めない。
const byRise = (source: Counts, before: Counts): Counts => {
  const previous = lookup(before);
  const rises = source.keys.map((key, index) => {
    const count = source.counts[index] ?? 0;
    return { key, count, rise: count - (previous.get(key) ?? 0) };
  });
  return reorder(
    source,
    rises.filter(({ rise }) => rise > 0).sort((a, b) => b.rise - a.rise || (a.key < b.key ? -1 : 1)),
  );
};

// 期間の間に作られたスタンプを、新しい順に並べる。traQに最初からある絵文字は、作った人がいないので除く。
// 全期間には、最初の投稿より前に作られたものも含める。
const stampsBorn = (names: Directory, { start, end }: { start: number; end: number }) =>
  [...names.stamps.values()]
    .map((stamp) => ({ ...stamp, createdAt: Date.parse(stamp.createdAt) }))
    .filter(({ creatorId, createdAt }) => createdAt >= start && createdAt < end && names.users.has(creatorId))
    .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));

const lifeOf = ({ period }: { period: string }, range: Range) => (period === 'all' ? { ...range, start: 0 } : range);

const newestStamps = (source: Counts, names: Directory, range: Range): Counts => {
  const counted = lookup(source);
  return reorder(
    source,
    stampsBorn(names, range).map(({ id }) => ({ key: id, count: counted.get(id) ?? 0 })),
  );
};

const seriesSpan = (range: Range): SeriesSpan => ({
  start: range.start,
  end: range.end,
  bucket: range.bucket,
  length: bucketStarts(range).length,
});

// 1年分を日ごとに数え直すと、上位50人だけでも読む量が多すぎる。長い期間は、月ごとの集計から描く。
const lineSpan = (range: Range): SeriesSpan => {
  const span = seriesSpan(range);
  const { months } = splitMonths(range);
  if (range.bucket !== 'day' || span.length < 300 || !months) return span;
  // 途中から始まる月と途中で終わる月は、低く見えてしまうので描かない。
  const whole = { start: startOfDay(months.from), end: startOfDay(months.to), bucket: 'month' as const };
  return { ...whole, length: bucketStarts(whole).length };
};

// 行に添える推移の点数。多すぎると形が潰れて読めない。
const linePoints = 40;
const shrink = (line: number[]) => {
  const size = Math.ceil(line.length / linePoints);
  if (size <= 1) return line;
  const result: number[] = [];
  for (let end = line.length; end > 0; end -= size) {
    result.unshift(line.slice(Math.max(0, end - size), end).reduce((sum, value) => sum + value, 0));
  }
  // 端数の区間は低く見えてしまうため、描かない。
  if (line.length % size !== 0) result.shift();
  return result;
};

// 指定したチャンネルとその下の階層のすべてか、ユーザーの学年。
const within = async (type: Target['type'], name: string | undefined) => {
  if (name === undefined) return undefined;
  const names = await getDirectory();
  if (type !== 'channel') {
    const path = find(names.sectionByName(name));
    return { path, has: (id: string) => names.sections.get(id) === path };
  }
  const { path } = find(names.channelByPath(name));
  return {
    path,
    has: (id: string) => {
      const target = names.channels.get(id)?.path;
      return target === path || target?.startsWith(`${path}/`) === true;
    },
  };
};

const ranking = async (params: Params<'ranking'>): Promise<Ranking> => {
  const type = targetTypes[params.kind];
  const { range, bots, scope, members } = await resolve(params);
  const [source, before, names, under] = await Promise.all([
    counts(params.kind, range, bots, scope),
    range.previous ? counts(params.kind, range.previous, bots, scope) : null,
    getDirectory(),
    within(type, params.under),
  ]);
  const scopes = [members, under].filter((scope) => scope !== undefined);
  const visible = scopes.length > 0 ? only(source, (key) => scopes.every((scope) => scope.has(key))) : source;
  const rising = params.sort === 'rise' && before !== null;
  const sorted = rising
    ? byRise(visible, before)
    : params.sort === 'new' && params.kind === 'stamp'
      ? newestStamps(visible, names, lifeOf(params, range))
      : visible;
  const result = toRanking(type, sorted, before, params, names);
  if (rising) {
    const [first] = toRanking(type, sorted, before, { limit: 1 }, names).rows;
    result.max = first ? first.count - (first.previous ?? 0) : 0;
    result.rising = true;
  }
  if (params.line) {
    const ids = result.rows.map((row) => row.target.id);
    const lines = await cached(`lines:${params.kind}:${range.start}-${range.end}:${bots}:${ids}`, () =>
      sparklines(params.kind, lineSpan(range), bots, ids),
    );
    result.rows.forEach((row, index) => {
      row.line = shrink(lines[index] ?? []);
    });
  }
  return result;
};

// 顔を並べる人数。
const facesShown = 7;

// 順位に並ぶチャンネルでよく話している人と、スタンプをよくつけている人。長い期間では順位より重いので、別に届ける。
const topUsers = async (params: Params<'people'>): Promise<PeopleView> => {
  const [{ range, bots, scope }, { rows }, names] = await Promise.all([
    resolve(params),
    ranking(params),
    getDirectory(),
  ]);
  const { kind } = params;
  const ids = rows.map(({ target }) => target.id);
  const top = await cached(`people:${kind}:${range.start}-${range.end}:${bots}:${scopeKey(scope)}:${ids}`, () =>
    topPeople(kind, range, bots, scope, ids, facesShown),
  );
  return Object.fromEntries(
    [...top].map(([id, { users, size }]) => [
      id,
      { users: users.flatMap((user) => names.users.get(user) ?? []), size },
    ]),
  );
};

// 推移の線は、2週間までなら1時間ごとに描く。日ごとでは点が少なすぎて、形にならない。
// 今日で終わる期間は、まだ来ていない時間を右に空けない。
const finely = (range: Range): Range => {
  if (range.bucket !== 'day' || range.end - range.start > 14 * DAY) return range;
  const next = (Math.floor(dataState().syncedAt / HOUR) + 1) * HOUR;
  return { ...range, bucket: 'hour', end: range.end - next < DAY ? Math.min(range.end, next) : range.end };
};

// 途中の刻みは、まだ増えるので落ち込みに見えないよう区別する。
const partialIndex = (range: Range) =>
  range.ongoing ? bucketStarts(range).findLastIndex((start) => start <= dataState().syncedAt) : null;

const compare = (count: number, previous: number | null | undefined): Compared => ({
  count,
  previous: previous ?? null,
});

const overviewView = async (params: Params<'overview'>): Promise<Result<'overview'>> => {
  const { range: whole, bots } = await resolve(params);
  const range = finely(whole);
  const { previous } = range;
  const [current, before, posters, previousPosters, channels, previousChannels, everyone] = await Promise.all([
    overview(seriesSpan(range), bots),
    previous && totals(previous, bots),
    counts('poster', whole, bots),
    previous && counts('poster', previous, bots),
    counts('channel', whole, bots),
    previous && counts('channel', previous, bots),
    bots ? null : totals(whole, true),
  ]);
  return {
    start: range.start,
    end: range.end,
    bucket: range.bucket,
    partial: partialIndex(range),
    series: [
      { key: 'posts', data: current.posts, previous: before?.posts ?? null },
      { key: 'stamps', data: current.stamps, previous: before?.stamps ?? null },
    ],
    posters: compare(posters.keys.length, previousPosters?.keys.length),
    channels: compare(channels.keys.length, previousChannels?.keys.length),
    chars: compare(current.chars, before?.chars),
    hiddenBotPosts: everyone ? everyone.posts - current.posts.total : 0,
  };
};

// 全期間の図は、最初の1件がある月から描く。後から入った人やできたチャンネルでは、大半が0の線になるため。
// 数か月だけでは推移が分からないので、1年分は残す。
const emptyMonths = (lines: number[][]) => {
  const first = Math.min(...lines.map((line) => line.findIndex((count) => count > 0)).filter((index) => index >= 0));
  return Math.max(0, Math.min(first, (lines[0]?.length ?? 0) - 12));
};

const activity = async (params: Params<'activity'>): Promise<ActivityView> => {
  const { range: whole, bots, scope } = await resolve(params);
  const range = finely(whole);
  const span = seriesSpan(range);
  const { user, channel, stamp } = scope;
  const post = (key: 'posts', filter: Scope) => ({
    key,
    load: () => postSeries(span, bots, filter),
    kind: 'channel' as const,
    filter,
  });
  const reaction = (key: 'given' | 'received' | 'stamps', filter: Scope) => ({
    key,
    load: () => stampSeries(span, bots, filter),
    kind: 'stamp' as const,
    filter,
  });
  const parts = user
    ? [post('posts', { user }), reaction('given', { giver: user }), reaction('received', { receiver: user })]
    : channel
      ? [post('posts', { channel }), reaction('stamps', { channel })]
      : [reaction('stamps', { stamp: find(stamp) })];
  const series = await Promise.all(
    parts.map(async ({ key, load, kind, filter }) => {
      const [data, before] = await Promise.all([
        load(),
        range.previous ? counts(kind, range.previous, bots, filter) : null,
      ]);
      return { key, data, previous: before?.total ?? null };
    }),
  );
  const skip = params.period === 'all' ? emptyMonths(series.map(({ data }) => data.counts)) : 0;
  const start = bucketStarts(range)[skip] ?? range.start;
  return {
    start,
    end: range.end,
    bucket: range.bucket,
    partial: partialIndex({ ...range, start }),
    series: series.map(({ data, ...rest }) => ({ ...rest, data: { ...data, counts: data.counts.slice(skip) } })),
  };
};

const toPosts = async (
  source: { ids: string[]; counts: number[] },
  page: Page,
  token: string,
  stampId?: string,
): Promise<PostsView> => {
  const { from, to } = pageOf(page);
  const rows = await Promise.all(
    source.ids.slice(from, to).map(async (id, index): Promise<PostRow | null> => {
      const message = await getMessageView(id, token);
      return message && { rank: from + index + 1, count: source.counts[from + index] ?? 0, message };
    }),
  );
  // 削除された投稿は順位だけを残して省く。
  const stamp = stampId === undefined ? undefined : (await getDirectory()).stamps.get(stampId);
  return {
    rows: rows.filter((row): row is PostRow => row !== null),
    size: source.ids.length,
    stamp: stamp ? { id: stamp.id, name: stamp.name } : null,
  };
};

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

// 階層ごとの件数の木。keptに入らないものは、いちばん近い階層の1マスにまとめる。
// 見ている階層そのものは、空の文字列で表す。
const channelTree = (
  base: string,
  kept: (Compared & { path: string })[],
  others: (Compared & { path: string })[],
): Compared & { nodes: MapTree[] } => {
  type Group = { own?: Compared; children: string[]; rest: Compared & { size: number } };
  const groups = new Map<string, Group>();
  const touch = (path: string): Group => {
    const group = groups.get(path) ?? { children: [], rest: { count: 0, previous: null, size: 0 } };
    if (!groups.has(path)) {
      groups.set(path, group);
      if (path !== base) touch(parentOf(path)).children.push(path);
    }
    return group;
  };
  touch(base);
  for (const { path, count, previous } of kept) touch(path).own = { count, previous };
  const add = (to: Compared, { count, previous }: Compared) => {
    to.count += count;
    if (previous !== null) to.previous = (to.previous ?? 0) + previous;
  };
  for (const item of others) {
    let at = item.path;
    while (at !== base && !groups.get(at)?.children.length) at = parentOf(at);
    const { rest } = touch(at);
    add(rest, item);
    // 今の期間に投稿のないものは、増減にだけ数える。
    if (item.count > 0) rest.size++;
  }
  const build = (path: string): Compared & { nodes: MapTree[] } => {
    const { own, children, rest } = touch(path);
    const total: Compared = { count: 0, previous: null };
    const nodes = children.map((child): MapTree => {
      const { nodes: inner, ...sum } = build(child);
      // 下に1つしかない階層は、枠を重ねずに中身だけを出す。
      const [only] = inner;
      return inner.length === 1 && only ? { ...only, ...sum } : { path: child, ...sum, nodes: inner };
    });
    if (own && own.count > 0) nodes.push({ path, ...own });
    nodes.sort((a, b) => b.count - a.count);
    // まとめた残りは、大きくても主役ではないので最後にする。
    if (rest.size > 0) nodes.push({ path, count: rest.count, previous: rest.previous, rest: rest.size });
    for (const node of nodes) add(total, node);
    if (rest.size === 0) add(total, rest);
    return { ...total, nodes };
  };
  return build(base);
};

type MapTree = Omit<MapNode, 'wide' | 'narrow' | 'nodes'> & { nodes?: MapTree[] };

type Item = Compared & { id: string };

// 期間に数えたものを多い順に、続けて、前の期間にだけあったものを0件として並べる。
// 前の期間にだけあったものも足さないと、まとめた増減が実際より大きく出る。
const comparedItems = async (kind: MapKind | CrowdKind, range: Range, bots: boolean): Promise<Item[]> => {
  if (!isRankingKind(kind)) {
    const { keys, counts: sizes } = await current(kind);
    return keys.map((id, index) => ({ id, count: sizes[index] ?? 0, previous: null }));
  }
  const [source, before] = await Promise.all([
    counts(kind, range, bots),
    range.previous && counts(kind, range.previous, bots),
  ]);
  const present = lookup(source);
  const previous = before && lookup(before);
  return [
    ...source.keys.map((id, index) => ({
      id,
      count: source.counts[index] ?? 0,
      previous: previous && (previous.get(id) ?? 0),
    })),
    ...(before?.keys ?? [])
      .filter((id) => !present.has(id))
      .map((id) => ({ id, count: 0, previous: previous?.get(id) ?? 0 })),
  ];
};

const sumUp = (items: Compared[]): Compared => ({
  count: items.reduce((sum, { count }) => sum + count, 0),
  previous: items.some(({ previous }) => previous !== null)
    ? items.reduce((sum, { previous }) => sum + (previous ?? 0), 0)
    : null,
});

// 1マスずつ描く数。残りは階層ごとに1マスにし、面積が全体の件数と合うようにする。
const mapCells = 240;

const map = async (params: Params<'map'>): Promise<MapView> => {
  const { range, bots } = await resolve(params);
  const [counted, names, under] = await Promise.all([
    comparedItems(params.kind, range, bots),
    getDirectory(),
    within('channel', params.under),
  ]);
  const items = counted.flatMap(({ id, count, previous }) => {
    const path = names.channels.get(id)?.path;
    return path === undefined || (under && !under.has(id)) ? [] : [{ path, count, previous }];
  });
  const present = items.filter(({ count }) => count > 0);
  const tree = channelTree(under?.path ?? '', present.slice(0, mapCells), [
    ...present.slice(mapCells),
    ...items.slice(present.length),
  ]);
  const boxes = (shape: 'wide' | 'narrow') => {
    const places = new Map<MapTree, Box>();
    nest(tree.nodes, mapWidths[shape], mapWidths[shape] / mapAspects[shape], (node, box) => places.set(node, box));
    return (node: MapTree) => places.get(node) ?? [0, 0, 0, 0];
  };
  const [wide, narrow] = [boxes('wide'), boxes('narrow')];
  const placed = (node: MapTree, parent: string): MapNode => {
    const { nodes: inner, ...rest } = node;
    // 間の階層を省いたときだけ、その名前も要る。
    const skipped = parentOf(node.path) !== parent && node.path !== parent;
    return {
      ...rest,
      ...(skipped && { short: find(names.channelByPath(node.path)).short }),
      wide: wide(node),
      narrow: narrow(node),
      ...(inner && { nodes: inner.map((child) => placed(child, node.path)) }),
    };
  };
  return {
    path: under?.path ?? null,
    count: tree.count,
    previous: tree.previous,
    nodes: tree.nodes.map((node) => placed(node, under?.path ?? '')),
  };
};

const crowd = async (params: Params<'crowd'>): Promise<CrowdView> => {
  const { range, bots } = await resolve(params);
  const [counted, names, under] = await Promise.all([
    comparedItems(params.kind, range, bots),
    getDirectory(),
    within('user', params.under),
  ]);
  const items = counted.flatMap((item) => {
    const user = names.users.get(item.id);
    if (!user || (under && !under.has(item.id))) return [];
    return [{ ...item, user, section: names.sections.get(item.id) ?? 'その他' }];
  });
  const present = items.filter(({ count }) => count > 0);
  const arranged = arrangeCrowd(present, !under);
  const view = { path: under?.path ?? null, ...sumUp(items) };
  if (!arranged) return { ...view, width: 0, sections: [], ticks: [] };
  const { lanes, laneOf, wide, narrow } = arranged;
  const members = Map.groupBy(items, ({ section }) => laneOf(section));
  return {
    ...view,
    width: narrow.width,
    sections: lanes.map(({ name, people }, index) => {
      const [across, tall] = [wide.lanes[index], narrow.lanes[index]];
      const everyone = members.get(name) ?? [];
      const drawn = new Set(people);
      const next = everyone.filter((person) => person.count > 0 && !drawn.has(person));
      // 名前の上に1列で並べる。数字の分は空けておく。
      const room = ((across?.width ?? 0) / 100) * wide.width - 48;
      const others = next.slice(0, Math.max(0, Math.floor(room / 12)));
      return {
        name,
        ...sumUp(everyone),
        wide: [across?.left ?? 0, across?.width ?? 0],
        narrow: [tall?.left ?? 0, tall?.width ?? 0],
        people: people.flatMap(({ user, count, previous }, at) => {
          const [spot, small] = [across?.spots[at], tall?.spots[at]];
          return spot && small ? [{ user, count, previous, wide: spot, narrow: small }] : [];
        }),
        others: others.map(({ user }) => user),
        rest: next.length - others.length,
      };
    }),
    ticks: wide.ticks.map(({ value, at }, index) => ({ value, wide: at, narrow: narrow.ticks[index]?.at ?? at })),
  };
};

// 山を描く本数の上限と、いちばん高い山の段数。
const trendColumns = 31;
const trendRows = 9;
// 1つの山にまとめる刻みの数。中途半端な日数や月数にはしない。
const trendSteps = { hour: [1, 2, 3, 6, 12], day: [1, 2, 3, 7, 14, 28], month: [1, 2, 3, 6, 12] };

const monthsBefore = (time: number, months: number) => {
  const { year, month } = civil(dayOf(time));
  return startOfDay(dayFrom(year, month - months, 1));
};

const trend = async (params: Params<'trend'>): Promise<TrendView> => {
  const { range, bots } = await resolve(params);
  const { bucket, ...span } = lineSpan(range);
  const starts = bucketStarts({ ...span, bucket });
  const merged = trendSteps[bucket].find((step) => starts.length / step <= trendColumns) ?? 12;
  // 月は、1月から数えて区切る。ほかは最後の山が短い期間にならないよう、端数を始まりの側で除く。
  const ahead = bucket === 'month' ? (civil(dayOf(span.start)).month - 1) % merged : -(starts.length % merged);
  const begins = starts.filter((_, index) => index + ahead >= 0 && (index === 0 || (index + ahead) % merged === 0));
  const start = begins[0] ?? span.start;
  const across = Math.max(1, Math.round(28 / begins.length));
  const [rows, all, before, names] = await Promise.all([
    cached(`trend:${bucket}:${span.start}-${span.end}:${bots}`, () =>
      stampTrend({ ...span, bucket, start }, bucket === 'month' ? monthsBefore(start, ahead) : start, merged, bots),
    ),
    counts('stamp', range, bots),
    range.previous && counts('stamp', range.previous, bots),
    getDirectory(),
  ]);
  const known = rows.filter(({ id }) => names.stamps.has(id));
  const towers = standouts(
    known,
    begins.length,
    (total, most) => Math.max(1, Math.round((trendRows * total) / most)) * across,
  );
  const chosen = towers.flatMap(({ items }, column) => items.map((item) => ({ ...item, column })));
  const shapes = { wide: grounds.wide(begins.length), narrow: grounds.narrow(begins.length) };
  const [wide, narrow] = [pile(chosen, begins.length, shapes.wide), pile(chosen, begins.length, shapes.narrow)];
  return {
    count: all.total,
    previous: before && before.total,
    bucket,
    width: shapes.narrow.width,
    columns: begins.map((from, column) => ({
      start: from,
      end: begins[column + 1] ?? span.end,
      stamps: chosen.flatMap(({ id, count: used, times, column: own }, index) => {
        const [stamp, across, tall] = [names.stamps.get(id), wide[index], narrow[index]];
        return stamp && across && tall && own === column
          ? [
              {
                stamp: { id, name: stamp.name },
                count: used,
                times: Math.round(times * 10) / 10,
                wide: across,
                narrow: tall,
              },
            ]
          : [];
      }),
    })),
  };
};

const births = async (params: Params<'births'>): Promise<BirthsView> => {
  const { range, bots } = await resolve(params);
  const [used, names] = await Promise.all([counts('stamp', range, bots), getDirectory()]);
  const counted = lookup(used);
  const born = stampsBorn(names, lifeOf(params, range))
    .map((stamp) => ({ ...stamp, count: counted.get(stamp.id) ?? 0 }))
    .sort((a, b) => b.count - a.count);
  const arranged = arrangeBalloons(born);
  const { holders, wide, narrow } = arranged ?? { holders: [] };
  const middle = (lane: { left: number; width: number } | undefined) => (lane ? lane.left + lane.width / 2 : 0);
  // 絵は四角いので、円に収まるくらいの大きさにする。
  const blockOf = ([x, y, size]: Spot): Block => [x, y, size * 0.86];
  return {
    count: born.length,
    previous: range.previous && stampsBorn(names, range.previous).length,
    width: narrow?.width ?? 0,
    holders: holders.flatMap(({ creatorId, since, rest }, index) => {
      const user = names.users.get(creatorId);
      return user
        ? [{ user, since, rest, wide: middle(wide?.lanes[index]), narrow: middle(narrow?.lanes[index]) }]
        : [];
    }),
    stamps: holders.flatMap(({ held }, holder) =>
      held.flatMap(({ id, name, count }, at) => {
        const [spot, small] = [wide?.lanes[holder]?.spots[at], narrow?.lanes[holder]?.spots[at]];
        return spot && small
          ? [{ stamp: { id, name }, count, holder, wide: blockOf(spot), narrow: blockOf(small) }]
          : [];
      }),
    ),
    ticks: (wide?.ticks ?? []).map(({ value, at }, index) => ({
      value,
      wide: at,
      narrow: narrow?.ticks[index]?.at ?? at,
    })),
  };
};

// 人の集まりに、顔を添える。大勢いるときは、よく投稿している人を先にする。
const gather = async <T extends { name: string; ids: string[] }>(rows: T[], limit: number) => {
  const [posts, names] = await Promise.all([counts('poster', allTime(), false), getDirectory()]);
  const used = lookup(posts);
  return rows.map(({ name, ids }): Gathering => ({
    name,
    count: ids.length,
    members: ids
      .toSorted((a, b) => (used.get(b) ?? 0) - (used.get(a) ?? 0) || (a < b ? -1 : 1))
      .flatMap((id) => names.users.get(id) ?? [])
      .slice(0, limit),
  }));
};

const groups = async ({ sort, ...page }: Params<'groups'>, { me }: Context): Promise<DesksView> => {
  const names = await getDirectory();
  const listed = [...names.groups.values()].filter(
    (group) => sort !== 'mine' || group.members.some((member) => member.id === me.id),
  );
  listed.sort((a, b) =>
    sort === 'size'
      ? b.members.length - a.members.length || a.name.localeCompare(b.name)
      : b.createdAt.localeCompare(a.createdAt),
  );
  const { from, to } = pageOf(page);
  const shown = listed.slice(from, to);
  const sets = shown.map(({ members }) => new Set(members.map(({ id }) => id)));
  const halls = hallsOf(sets);
  // 会場の中の円卓に座っている人は、会場の持ち主の席には重ねて出さない。
  const seated = sets.map((set, index) =>
    halls.reduce((left, hall, at) => (hall === index ? left.difference(sets[at] ?? new Set()) : left), set),
  );
  const rows = await gather(
    shown.map(({ name }, index) => ({ name, ids: [...(seated[index] ?? [])] })),
    seats,
  );
  const desks = rows.map(({ name, count, members }) => setDesk(`@${name}`, members.length, count - members.length));
  const plans = deskWidths.map((width) =>
    arrangeDesks(
      desks.map(({ radius }) => radius),
      halls,
      width,
    ),
  );
  return {
    desks: rows.flatMap(({ name, members }, index) => {
      const desk = desks[index];
      return desk
        ? [
            {
              name,
              count: sets[index]?.size ?? 0,
              members,
              ...desk,
              hall: halls[index] !== undefined || halls.includes(index),
              places: plans.map(({ spots }) => spots[index] ?? [0, 0]),
            },
          ]
        : [];
    }),
    size: listed.length,
    heights: plans.map(({ height }) => height),
  };
};

// 番号だけが違うタグがこれだけあれば、1つにまとめる。まとめないと、同じ名前ばかりが何ページも続く。
const similarTags = 10;
// 番号違いのタグは、2の次に10ではなく3が来るように並べる。
const byNumber = new Intl.Collator('ja', { numeric: true });

const tags = async ({ sort, like, ...page }: Params<'tags'>, { me }: Context): Promise<GatheringsView> => {
  const [{ keys, counts }, mine] = await Promise.all([current('tags'), sort === 'mine' ? myTags(me.id) : null]);
  const listed = mine ? keys.filter((name) => mine.includes(name)) : keys;
  const groups = Map.groupBy(listed, tagPattern);
  // 自分のタグは少ないので、まとめずに並べる。
  const similar = (name: string) => {
    const size = like || mine ? 0 : (groups.get(tagPattern(name))?.length ?? 0);
    return size >= similarTags ? size - 1 : 0;
  };
  const sizes = new Map(like ? keys.map((name, index) => [name, counts[index] ?? 0]) : []);
  const shown = like
    ? (groups.get(tagPattern(like)) ?? []).toSorted(
        (a, b) => (sizes.get(b) ?? 0) - (sizes.get(a) ?? 0) || byNumber.compare(a, b),
      )
    : listed.filter((name) => !similar(name) || groups.get(tagPattern(name))?.[0] === name);
  const { from, to } = pageOf(page);
  const names = shown.slice(from, to);
  const users = await taggedUsers(names);
  const rows = await gather(
    names.map((name) => ({ name, ids: users.get(name) ?? [] })),
    facesShown,
  );
  return {
    rows: rows.map((row) => (similar(row.name) ? { ...row, similar: similar(row.name) } : row)),
    size: shown.length,
  };
};

const cachedPosts = (range: Range, bots: boolean, scope: Scope) =>
  cached(`posts:${range.start}-${range.end}:${bots}:${scopeKey(scope)}`, () => topPosts(range, bots, scope));

const posts = async (params: Params<'posts'>, { token }: Context): Promise<PostsView> => {
  const { range, bots, scope } = await resolve(params);
  return toPosts(await cachedPosts(range, bots, scope), params, token, scope.stamp);
};

const lifetimeOf = (source: Counts, id: string): Lifetime => {
  const index = source.keys.indexOf(id);
  return index === -1 ? { count: 0, rank: null } : { count: source.counts[index] ?? 0, rank: index + 1 };
};

const allTime = () => resolvePeriod('all' as Period, dataState());
const current = (kind: CurrentKind) => cached(`current:${kind}`, () => countCurrent(kind));
const myTags = (id: string) => cached(`tags:${id}`, () => userTags(id));

const search = async ({ q, type, limit = 8 }: Params<'search'>): Promise<SearchHit[]> => {
  const names = await getDirectory();
  const query = q
    .trim()
    .toLowerCase()
    .replace(/^[#@:]+|:+$/g, '');
  // 完全一致、前方一致、部分一致の順に並べ、同じならよく使われているものを先にする。
  const rate = (text: string) => {
    const value = text.toLowerCase();
    if (value === query) return 0;
    if (value.startsWith(query)) return 1;
    const at = value.indexOf(query);
    if (at === -1) return undefined;
    return value[at - 1] === '/' ? 2 : 3;
  };
  const collect = async (
    hitType: SearchHit['type'],
    kind: RankingKind | CurrentKind,
    items: Iterable<{ id: string; labels: string[] }>,
  ) => {
    const usage = lookup(
      kind === 'members' || kind === 'tags' ? await current(kind) : await counts(kind as RankingKind, allTime(), true),
    );
    const hits: { id: string; score: number; used: number }[] = [];
    for (const { id, labels } of items) {
      const score = Math.min(...labels.map((label) => rate(label) ?? Infinity));
      if (score !== Infinity) hits.push({ id, score, used: usage.get(id) ?? 0 });
    }
    hits.sort((a, b) => a.score - b.score || b.used - a.used);
    return hits.slice(0, limit).map((hit) => target(hitType, hit.id, names) as SearchHit);
  };
  const sources = {
    user: () =>
      collect(
        'user',
        'poster',
        [...names.users.values()].map((user) => ({ id: user.id, labels: [user.name, user.displayName] })),
      ),
    channel: () =>
      collect(
        'channel',
        'channel',
        [...names.channels.values()].map(({ id, path }) => ({ id, labels: [path, path.split('/').at(-1) ?? path] })),
      ),
    stamp: () =>
      collect(
        'stamp',
        'stamp',
        [...names.stamps.values()].map(({ id, name }) => ({ id, labels: [name] })),
      ),
    group: () =>
      collect(
        'group',
        'members',
        [...names.groups.values()].map(({ id, name }) => ({ id, labels: [name] })),
      ),
    tag: async () =>
      collect(
        'tag',
        'tags',
        (await current('tags')).keys.map((name) => ({ id: name, labels: [name] })),
      ),
  };
  if (type) return sources[type]();
  return (await Promise.all([sources.user(), sources.channel(), sources.stamp(), sources.group()])).flat();
};

const subscriptions = async (params: Params<'subscriptions'>, { token }: Context): Promise<Result<'subscriptions'>> => {
  const { range, bots } = await resolve(params);
  const [source, mine, names] = await Promise.all([
    counts('channel', range, bots),
    traq.mySubscriptions(token),
    getDirectory(),
  ]);
  const levels = new Map(mine.map(({ channelId, level }) => [channelId, level as number]));
  const listed = params.level ? only(source, (key) => levels.get(key) === params.level) : source;
  const result = toRanking('channel', listed, null, params, names);
  for (const row of result.rows) row.level = levels.get(row.target.id) ?? 0;
  return {
    ...result,
    subscribed: only(source, (key) => (levels.get(key) ?? 0) > 0).total,
    posts: source.total,
  };
};

const yearRange = (year: number): Span => ({
  start: startOfDay(dayFrom(year, 1, 1)),
  end: startOfDay(dayFrom(year + 1, 1, 1)),
});

const yearTotals = async (year: number) => {
  const range = yearRange(year);
  const [posters, given, received] = await Promise.all([
    counts('poster', range, true),
    counts('giver', range, true),
    counts('receiver', range, true),
  ]);
  return { posters, given, received };
};

const recapTotals = async (id: string, year: number): Promise<RecapTotals> => {
  const { posters, given, received } = await yearTotals(year);
  return {
    posts: lifetimeOf(posters, id).count,
    chars: posters.chars[posters.keys.indexOf(id)] ?? 0,
    given: lifetimeOf(given, id).count,
    received: lifetimeOf(received, id).count,
  };
};

const recapUser = async (name: string) => find((await getDirectory()).userByName(name));

const recapPosts = async ({ user, year, stamp }: Params<'recapPosts'>, { token }: Context) => {
  const { id } = await recapUser(user);
  const stampId = stamp === undefined ? undefined : find((await getDirectory()).stampByName(stamp)).id;
  const range = yearRange(year);
  const source = await cached(`posts:${year}:${id}:${stampId ?? ''}`, () =>
    topPosts(range, true, { receiver: id, stamp: stampId }),
  );
  return toPosts(source, { limit: 10 }, token, stampId);
};

const recapStamps = (id: string, year: number) =>
  Promise.all([
    counts('stamp', yearRange(year), true, { giver: id }),
    counts('stamp', yearRange(year), true, { receiver: id }),
  ]);

const recap = async ({ user, year }: Params<'recap'>, context: Context): Promise<RecapView> => {
  const { id } = await recapUser(user);
  const range = yearRange(year);
  const [names, current, previous, activityOfYear, channels, stampChannels, [given, received], highlights] =
    await Promise.all([
      getDirectory(),
      recapTotals(id, year),
      recapTotals(id, year - 1),
      cached(`recap:${id}:${year}`, () => yearActivity(id, year)),
      counts('channel', range, true, { user: id }),
      counts('stampChannel', range, true, { giver: id }),
      recapStamps(id, year),
      recapPosts({ user, year }, context),
    ]);
  const rows = (type: 'channel' | 'stamp', source: Counts) => toRanking(type, source, null, { limit: 10 }, names).rows;
  return {
    year,
    current,
    previous,
    ...activityOfYear,
    channels: rows('channel', channels),
    channelCount: channels.keys.length,
    stampChannels: rows('channel', stampChannels),
    givenStamps: rows('stamp', given),
    givenStampCount: given.keys.length,
    receivedStamps: rows('stamp', received),
    receivedStampCount: received.keys.length,
    highlights,
  };
};

// 全員の1年分を数えるので1秒以上かかる。数分では変わらない値なので、取り込みのたびに捨てず、1日使う。
const means = new Cache<Awaited<ReturnType<typeof stampMeans>>>({ ttl: 24 * 3600, maxEntries: 20 });
const usualStamps = (year: number) => means.get(String(year), () => stampMeans(year));

const recapComparison = async ({ user, year }: Params<'recapComparison'>): Promise<RecapComparison> => {
  const { id } = await recapUser(user);
  const [names, { posters, given, received }, [givenStamps, receivedStamps], mean] = await Promise.all([
    getDirectory(),
    yearTotals(year),
    recapStamps(id, year),
    usualStamps(year),
  ]);
  const ownChars = posters.chars[posters.keys.indexOf(id)] ?? 0;
  const byRatio = (source: Counts, direction: 'given' | 'received'): RatioRow[] =>
    toRanking('stamp', { ...source }, null, { limit: 100 }, names)
      .rows.flatMap((row) => {
        const usual = mean[direction].get(row.target.id);
        return usual ? [{ ...row, ratio: row.count / usual }] : [];
      })
      .sort((a, b) => b.ratio - a.ratio)
      .slice(0, 10)
      .map((row, index) => ({ ...row, rank: index + 1 }));
  return {
    ranks: {
      posts: lifetimeOf(posters, id).rank,
      chars: ownChars ? posters.chars.filter((chars) => chars > ownChars).length + 1 : null,
      given: lifetimeOf(given, id).rank,
      received: lifetimeOf(received, id).rank,
    },
    givenStamps: byRatio(givenStamps, 'given'),
    receivedStamps: byRatio(receivedStamps, 'received'),
  };
};

const raw = async ({ kind, ...query }: Params<'raw'>): Promise<RawView> => {
  const [rows, names] = await Promise.all([
    cached(`raw:${kind}:${JSON.stringify(query)}`, () => queryRaw(kind, query)),
    getDirectory(),
  ]);
  const types = { user: 'user', messageUser: 'user', channel: 'channel', stamp: 'stamp' } as const;
  const { groupBy } = query;
  const type = groupBy && groupBy in types ? types[groupBy as keyof typeof types] : undefined;
  const selected: RawView['selected'] = {};
  for (const key of ['userId', 'messageUserId', 'channelId', 'stampId'] as const) {
    const id = query[key];
    if (id) selected[key] = target(key === 'channelId' ? 'channel' : key === 'stampId' ? 'stamp' : 'user', id, names);
  }
  return {
    rows: rows.map((row) => {
      const count = Number(row[query.target === 'contentSum' ? 'contentSum' : 'count']);
      const value = groupBy ? String(row[groupBy]) : undefined;
      if (value === undefined) return { count };
      if (type) return { target: target(type, value, names), count };
      return groupBy === 'message' ? { message: value, count } : { time: value, count };
    }),
    selected,
  };
};

// 期間によらない累計。集計に時間がかかることがあるので、画面の見出しに使う問い合わせとは分ける。
const lifetime = async (params: Params<'lifetime'>): Promise<LifetimeView> => {
  const names = await getDirectory();
  if (params.user !== undefined) {
    const { id, bot } = find(names.userByName(params.user));
    const [posts, given, received] = await Promise.all([
      counts('poster', allTime(), bot),
      counts('giver', allTime(), bot),
      counts('receiver', allTime(), bot),
    ]);
    return {
      posts: lifetimeOf(posts, id),
      given: lifetimeOf(given, id),
      received: lifetimeOf(received, id),
    };
  }
  if (params.channel !== undefined) {
    const { id } = find(names.channelByPath(params.channel));
    const [posts, stamps, subscribers] = await Promise.all([
      counts('channel', allTime(), false),
      counts('stampChannel', allTime(), false),
      current('subscribers'),
    ]);
    return {
      posts: lifetimeOf(posts, id),
      stamps: lifetimeOf(stamps, id),
      subscribers: lifetimeOf(subscribers, id),
    };
  }
  const { id } = find(names.stampByName(params.stamp ?? ''));
  return { stamps: lifetimeOf(await counts('stamp', allTime(), false), id) };
};

const metricPeriods: Record<string, number> = { '15m': 0.25, '1h': 1, '6h': 6, '24h': 24, '7d': 168, all: Infinity };

// 結果がデータの版だけで決まるものは、組み立てたあとの形で覚える。
const remembered =
  <N extends QueryName>(name: N, load: (params: Params<N>) => Promise<Result<N>>) =>
  (params: Params<N>) =>
    cached(queryKey(name, params), () => load(params));

export const views: { [N in QueryName]: (params: Params<N>, context: Context) => Promise<Result<N>> } = {
  me: async (_, { me }) => me,
  overview: remembered('overview', overviewView),
  activity: remembered('activity', activity),
  ranking,
  people: topUsers,
  crowd: remembered('crowd', crowd),
  trend: remembered('trend', trend),
  births: remembered('births', births),
  current: async (params) => {
    const type = targetTypes[params.kind];
    const [source, under] = await Promise.all([current(params.kind), within(type, params.under)]);
    return toRanking(type, under ? only(source, under.has) : source, null, params, await getDirectory());
  },
  map: remembered('map', map),
  posts,
  user: async ({ name }) => {
    const names = await getDirectory();
    const user = find(names.userByName(name));
    return {
      user,
      groups: [...names.groups.values()]
        .filter((group) => group.members.some((member) => member.id === user.id))
        .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
        .map(groupRef),
      tags: await myTags(user.id),
    };
  },
  channel: async ({ name }) => {
    const names = await getDirectory();
    const channel = find(names.channels.get(find(names.channelByPath(name)).id));
    return {
      channel: { id: channel.id, path: channel.path, short: channel.short },
      topic: channel.topic,
      archived: channel.archived,
      children: channel.children
        .flatMap((id) => names.channels.get(id) ?? [])
        .filter((child) => !child.archived)
        .map(({ id, path, short }) => ({ id, path, short }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    };
  },
  stamp: async ({ name }) => {
    const names = await getDirectory();
    const stamp = find(names.stampByName(name));
    return {
      stamp: { id: stamp.id, name: stamp.name },
      creator: names.users.get(stamp.creatorId) ?? null,
    };
  },
  group: async ({ name }) => {
    const names = await getDirectory();
    const group = find(names.groupByName(name));
    return {
      group: groupRef(group),
      description: group.description,
      members: group.members
        .flatMap(({ id }) => names.users.get(id) ?? [])
        .sort((a, b) => a.name.localeCompare(b.name)),
      admins: group.admins,
    };
  },
  lifetime,
  groups,
  tags,
  tagged: async ({ name }) => {
    const [users, names] = await Promise.all([taggedUsers([name]), getDirectory()]);
    return (users.get(name) ?? [])
      .flatMap((id) => names.users.get(id) ?? [])
      .sort((a, b) => a.name.localeCompare(b.name));
  },
  message: async ({ id }, { token }): Promise<MessageView | null> => getMessageView(id, token),
  link: ({ url }, { token }) => getLink(url, token),
  search,
  subscriptions,
  recap,
  recapComparison,
  recapPosts,
  raw,
  metrics: async ({ period, sort, order, limit }) => {
    const hours = metricPeriods[period] ?? 24;
    const after = hours === Infinity ? 0 : Date.now() - hours * 3_600_000;
    return { rows: await listMetrics(after, sort as MetricSort, order !== 'asc', limit), buckets: metricLabels };
  },
};

export const runQuery = <N extends QueryName>(name: N, params: Params<N>, context: Context): Promise<Result<N>> =>
  views[name](params, context);

// 開かれることの多い画面の集計を、誰かが開く前に済ませておく。
export const warm = async () => {
  const params = filterParams(defaultFilter);
  const range = resolvePeriod(defaultFilter.period, dataState());
  const day = resolvePeriod('24h' as Period, dataState());
  const tasks = [
    () => views.overview(params, undefined as never),
    ...(['poster', 'channel', 'stamp', 'giver', 'receiver', 'stampChannel'] as const).map(
      (kind) => () => ranking({ ...params, kind, line: true }),
    ),
    () => topUsers({ ...params, kind: 'channel' }),
    () => trend(params),
    () => trend({ ...params, period: 'all' }),
    ...[range, day].map((span) => () => cachedPosts(span, false, {})),
    ...(['poster', 'giver', 'receiver', 'channel', 'stampChannel', 'stamp'] as const).map(
      (kind) => () => counts(kind, allTime(), false),
    ),
    // 全期間の顔は、数え直すのに1〜2秒かかる。
    ...(['channel', 'stampChannel', 'stamp'] as const).map(
      (kind) => () => topUsers({ ...params, kind, period: 'all', limit: 50 }),
    ),
    () => topUsers({ ...params, kind: 'channel', period: 'all' }),
    () => current('subscribers'),
    // 振り返りは、年が明けてからも前の年がよく開かれる。
    ...[0, 1].map((ago) => () => usualStamps(civil(dayOf(dataState().syncedAt)).year - ago)),
  ];
  // 利用者の問い合わせを待たせないよう、1つずつ流す。
  for (const task of tasks) await task();
};
