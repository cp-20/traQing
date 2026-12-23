import type { Bucket } from '@/shared/period';
import type { PeopleKind } from '@/shared/queries';
import { isoDay, startOfDay } from '@/shared/time';
import type { Fragment } from './client';
import { sql } from './client';
import { type Kind, kinds, monthOf, nextMonth, topPostLimit } from './rollup';

export type Span = { start: number; end: number };

// 集計する対象の絞り込み。userは投稿者、giverはスタンプをつけた人、receiverはスタンプをもらった人。
export type Scope = { user?: string; channel?: string; stamp?: string; giver?: string; receiver?: string };

export type Counts = { keys: string[]; counts: number[]; chars: number[]; total: number };

const isPostKind = (kind: Kind) => kind === 'poster' || kind === 'channel';

const keyColumns = {
  poster: sql`user_id`,
  channel: sql`channel_id`,
  giver: sql`user_id`,
  receiver: sql`message_user_id`,
  stampChannel: sql`channel_id`,
  stamp: sql`stamp_id`,
} satisfies Record<Kind, Fragment>;

const during = ({ start, end }: Span) => sql`created_at >= ${new Date(start)} AND created_at < ${new Date(end)}`;

// 1人ずつ数えるとき、その人がBotかどうかは決まっているので条件に書かない。
// 書くと索引にない列を見るために表本体を読み、初回が10倍以上遅くなる。Botを絞り込むときは、呼び出し側がbotsをtrueにする。
const postBots = (known: { poster: boolean }, bots: boolean) => (bots || known.poster ? sql`` : sql`AND NOT is_bot`);

// Botを除くときは、投稿者がBotのものと、つけた人がBotのものの両方を除く。
const stampBots = (known: { giver: boolean; receiver: boolean }, bots: boolean) => [
  bots || known.receiver ? sql`` : sql`AND NOT is_bot`,
  bots || known.giver ? sql`` : sql`AND NOT is_bot_message`,
];

const postFilter = ({ user, channel }: Scope, bots: boolean) => [
  user ? sql`AND user_id = ${user}` : sql``,
  channel ? sql`AND channel_id = ${channel}` : sql``,
  postBots({ poster: user !== undefined }, bots),
];

const stampFilter = ({ giver, receiver, channel, stamp }: Scope, bots: boolean) => [
  giver ? sql`AND user_id = ${giver}` : sql``,
  receiver ? sql`AND message_user_id = ${receiver}` : sql``,
  channel ? sql`AND channel_id = ${channel}` : sql``,
  stamp ? sql`AND stamp_id = ${stamp}` : sql``,
  ...stampBots({ giver: giver !== undefined, receiver: receiver !== undefined }, bots),
];

const isGlobal = (scope: Scope) => Object.values(scope).every((value) => value === undefined);

// 範囲を、月次集計で賄える月と、両端の余りに分ける。
export const splitMonths = ({ start, end }: Span) => {
  const from = startOfDay(monthOf(start)) === start ? monthOf(start) : nextMonth(monthOf(start));
  const to = monthOf(end);
  if (from >= to) return { months: undefined, edges: [{ start, end }] };
  const edges = [
    { start, end: startOfDay(from) },
    { start: startOfDay(to), end },
  ].filter((edge) => edge.start < edge.end);
  return { months: { from, to }, edges };
};

const rawCounts = (kind: Kind, span: Span, scope: Scope, bots: boolean) =>
  isPostKind(kind)
    ? sql`SELECT ${keyColumns[kind]} AS key, count(*) AS count, sum(length(content)) AS chars
          FROM messages WHERE ${during(span)} ${postFilter(scope, bots)} GROUP BY 1`
    : sql`SELECT ${keyColumns[kind]} AS key, count(*) AS count, 0 AS chars
          FROM message_stamps WHERE ${during(span)} ${stampFilter(scope, bots)} GROUP BY 1`;

// 絞り込みがあるときは文字数を数えない。本文を読まずに索引だけで済ませるため。
export const scopedCounts = (kind: Kind, span: Span, scope: Scope, bots: boolean) =>
  isPostKind(kind)
    ? sql`SELECT ${keyColumns[kind]} AS key, count(*)::int, 0
          FROM messages WHERE ${during(span)} ${postFilter(scope, bots)} GROUP BY 1 ORDER BY 2 DESC, 1`
    : sql`SELECT ${keyColumns[kind]} AS key, count(*)::int, 0
          FROM message_stamps WHERE ${during(span)} ${stampFilter(scope, bots)} GROUP BY 1 ORDER BY 2 DESC, 1`;

// 対象ごとの件数を多い順に、全件返す。順位・ページ送り・前の期間との比較は、この結果だけで求まる。
export const countBy = async (kind: Kind, span: Span, bots: boolean, scope: Scope = {}): Promise<Counts> => {
  if (!isGlobal(scope)) return toCounts(await scopedCounts(kind, span, scope, bots).values());
  const { months, edges } = splitMonths(span);
  const parts = edges.map((edge) => rawCounts(kind, edge, scope, bots));
  if (months) {
    parts.push(sql`SELECT key, count, chars FROM stats_monthly
      WHERE kind = ${kinds[kind]}::int AND month >= ${isoDay(months.from)} AND month < ${isoDay(months.to)}
      ${bots ? sql`` : sql`AND NOT is_bot`}`);
  }
  const union = parts.flatMap((part, index) => (index === 0 ? [part] : [sql`UNION ALL`, part]));
  return toCounts(
    await sql`SELECT key, sum(count)::int, sum(chars)::float8 FROM (${union}) AS parts GROUP BY key ORDER BY 2 DESC, 1`.values(),
  );
};

const toCounts = (rows: [string, number, number][]): Counts => {
  const keys: string[] = [];
  const counts: number[] = [];
  const chars: number[] = [];
  let total = 0;
  for (const [key, count, length] of rows) {
    keys.push(key);
    counts.push(count);
    chars.push(length);
    total += count;
  }
  return { keys, counts, chars, total };
};

export type Series = {
  // 刻みごとの件数。
  counts: number[];
  // 曜日 (日曜始まり) × 時刻の168マス。
  week: number[];
  total: number;
};

const local = sql`(created_at + interval '9 hours')`;

// 1970年からの通し番号。日はそのまま、時は24倍、月は12倍した年に足す。
const bucketIndex = {
  hour: (time: Fragment) => sql`floor(extract(epoch FROM ${time}) / 3600)::int`,
  day: (time: Fragment) => sql`(${time}::date - DATE '1970-01-01')`,
  month: (time: Fragment) => sql`(extract(year FROM ${time}) * 12 + extract(month FROM ${time}) - 1)::int`,
} satisfies Record<Bucket, (time: Fragment) => Fragment>;

const bucketNumber = (bucket: Bucket, start: number) => {
  const shifted = new Date(start + 9 * 3_600_000);
  if (bucket === 'hour') return Math.floor(+shifted / 3_600_000);
  if (bucket === 'day') return Math.floor(+shifted / 86_400_000);
  return shifted.getUTCFullYear() * 12 + shifted.getUTCMonth();
};

const slot = (time: Fragment) => sql`(extract(dow FROM ${time}) * 24 + extract(hour FROM ${time}))::int`;

export type SeriesSpan = Span & { bucket: Bucket; length: number };

const fillSeries = (rows: [number | null, number | null, number][], { bucket, start, length }: SeriesSpan): Series => {
  const counts = new Array<number>(length).fill(0);
  const week = new Array<number>(168).fill(0);
  const origin = bucketNumber(bucket, start);
  let total = 0;
  for (const [index, cell, count] of rows) {
    if (cell !== null) {
      week[cell] = count;
      total += count;
    } else if (index !== null) counts[index - origin] = count;
  }
  return { counts, week, total };
};

export const seriesQuery = (table: 'messages' | 'stamps', span: SeriesSpan, bots: boolean, scope: Scope) => sql`
  SELECT bucket, slot, count(*)::int FROM (
    SELECT ${bucketIndex[span.bucket](local)} AS bucket, ${slot(local)} AS slot
    FROM ${table === 'messages' ? sql`messages` : sql`message_stamps`}
    WHERE ${during(span)} ${table === 'messages' ? postFilter(scope, bots) : stampFilter(scope, bots)}
  ) AS items GROUP BY GROUPING SETS ((bucket), (slot))`;

export const postSeries = async (span: SeriesSpan, bots: boolean, scope: Scope): Promise<Series> =>
  fillSeries(await seriesQuery('messages', span, bots, scope).values(), span);

export const stampSeries = async (span: SeriesSpan, bots: boolean, scope: Scope): Promise<Series> =>
  fillSeries(await seriesQuery('stamps', span, bots, scope).values(), span);

export type Overview = { posts: Series; stamps: Series; chars: number };

// 全体の推移は、1時間ごとの集計から求める。範囲の端は必ず正時なので、余りは出ない。
export const overview = async (span: SeriesSpan, bots: boolean): Promise<Overview> => {
  const time = sql`(hour + interval '9 hours')`;
  const rows: [number | null, number | null, number, number, number][] = await sql`
    SELECT bucket, slot, sum(messages)::int, sum(stamps)::int, sum(chars)::float8 FROM (
      SELECT ${bucketIndex[span.bucket](time)} AS bucket, ${slot(time)} AS slot, messages, stamps, chars
      FROM stats_hourly WHERE hour >= ${new Date(span.start)} AND hour < ${new Date(span.end)}
      ${bots ? sql`` : sql`AND NOT is_bot`}
    ) AS hours GROUP BY GROUPING SETS ((bucket), (slot))`.values();
  return {
    posts: fillSeries(
      rows.map(([bucket, cell, posts]) => [bucket, cell, posts]),
      span,
    ),
    stamps: fillSeries(
      rows.map(([bucket, cell, , stamps]) => [bucket, cell, stamps]),
      span,
    ),
    chars: rows.reduce((sum, [, cell, , , chars]) => (cell === null ? sum : sum + chars), 0),
  };
};

export type Totals = { posts: number; stamps: number; chars: number };

// 前の期間は「同じだけ時間がたったところまで」なので、正時に揃わない端は生テーブルから数える。
export const totals = async (span: Span, bots: boolean): Promise<Totals> => {
  const hour = 3_600_000;
  const end = Math.floor(span.end / hour) * hour;
  const rest = { start: end, end: span.end };
  const [[row], [posts], [stamps]] = await Promise.all([
    sql`SELECT coalesce(sum(messages), 0)::int AS posts, coalesce(sum(stamps), 0)::int AS stamps, coalesce(sum(chars), 0)::float8 AS chars
        FROM stats_hourly WHERE hour >= ${new Date(span.start)} AND hour < ${new Date(end)}
        ${bots ? sql`` : sql`AND NOT is_bot`}`,
    sql`SELECT count(*)::int AS count, coalesce(sum(length(content)), 0)::float8 AS chars
        FROM messages WHERE ${during(rest)} ${postFilter({}, bots)}`,
    sql`SELECT count(*)::int AS count FROM message_stamps WHERE ${during(rest)} ${stampFilter({}, bots)}`,
  ]);
  return { posts: row.posts + posts.count, stamps: row.stamps + stamps.count, chars: row.chars + posts.chars };
};

export type TopPosts = { ids: string[]; counts: number[] };

const toTopPosts = (rows: [string, number][]): TopPosts => ({
  ids: rows.map(([id]) => id),
  counts: rows.map(([, count]) => count),
});

// 期間中に投稿されたメッセージを、ついたスタンプの多い順に返す。
export const topPosts = async (span: Span, bots: boolean, scope: Scope = {}): Promise<TopPosts> => {
  if (!isGlobal(scope)) {
    // 多い順に並べてから投稿日時を確かめる。上位が埋まった時点で止まるので、残りの投稿は読まない。
    return toTopPosts(
      await sql`SELECT t.message_id, t.count FROM (
          SELECT message_id, count(*)::int AS count FROM message_stamps
          WHERE created_at >= ${new Date(span.start)} ${stampFilter(scope, bots)}
          GROUP BY 1 ORDER BY 2 DESC, 1
        ) AS t JOIN messages m ON m.id = t.message_id
        WHERE m.created_at >= ${new Date(span.start)} AND m.created_at < ${new Date(span.end)}
        ORDER BY t.count DESC, t.message_id LIMIT ${topPostLimit}`.values(),
    );
  }
  return (await topFromMonths(span, bots)) ?? topFromRaw(span, bots);
};

const inMonths = (span: Span, bots: boolean) => {
  const { months } = splitMonths(span);
  return months
    ? sql`SELECT message_id, count FROM stats_top_posts
        WHERE month >= ${isoDay(months.from)} AND month < ${isoDay(months.to)} AND with_bots = ${bots}`
    : sql`SELECT NULL::uuid AS message_id, 0 AS count WHERE false`;
};

// 途中から始まる月や途中で終わる月も、その月の上位から期間の外の投稿を除いて使う。
// 月の上位に入らなかった投稿は、その月の最下位より多くはない。最下位が全体の100位より少なければ、漏れはない。
const topFromMonths = async (span: Span, bots: boolean): Promise<TopPosts | undefined> => {
  const partial = splitMonths(span).edges.flatMap(({ start, end }) => [monthOf(start), monthOf(end - 1)]);
  const rows: [string, number, number][] = await sql`
    WITH partial AS (
      SELECT month, message_id, count FROM stats_top_posts
      WHERE month = ANY(${sql.array(partial.map(isoDay), 'date')}) AND with_bots = ${bots}
    ), floor AS (
      SELECT coalesce(max(lowest), 0) AS lowest FROM (
        SELECT min(count) AS lowest FROM partial GROUP BY month HAVING count(*) >= ${topPostLimit}
      ) AS lists
    )
    SELECT message_id, count, (SELECT lowest FROM floor)::int AS floor FROM (
      ${inMonths(span, bots)}
      UNION ALL
      SELECT p.message_id, p.count FROM partial p JOIN messages m ON m.id = p.message_id
      WHERE m.created_at >= ${new Date(span.start)} AND m.created_at < ${new Date(span.end)}
    ) AS parts ORDER BY count DESC, message_id LIMIT ${topPostLimit}`.values();
  const floor = rows[0]?.[2];
  const last = rows.length < topPostLimit ? 0 : (rows.at(-1)?.[1] ?? 0);
  if (partial.length > 0 && (floor === undefined || (floor > 0 && floor >= last))) return undefined;
  return toTopPosts(rows.map(([id, count]) => [id, count]));
};

const topFromRaw = async (span: Span, bots: boolean): Promise<TopPosts> => {
  const parts = splitMonths(span).edges.map(
    (edge) => sql`UNION ALL (SELECT m.id AS message_id, count(*)::int AS count
      FROM messages m JOIN message_stamps s ON s.message_id = m.id
      WHERE m.created_at >= ${new Date(edge.start)} AND m.created_at < ${new Date(edge.end)}
        AND s.created_at >= ${new Date(edge.start)} ${bots ? sql`` : sql`AND NOT m.is_bot AND NOT s.is_bot_message`}
      GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT ${topPostLimit})`,
  );
  return toTopPosts(
    await sql`SELECT message_id, count FROM (${inMonths(span, bots)} ${parts}) AS parts
      ORDER BY count DESC, message_id LIMIT ${topPostLimit}`.values(),
  );
};

// 刻みごとに数えたもの。bucketは0から始まる番号、peopleはつけた人の数。
export type Counted = { bucket: number; id: string; count: number; people: number };

// 刻みごとの、スタンプごとの件数。originから数えて、mergedの数ずつを1つにまとめる。
export const stampTrend = async (
  span: SeriesSpan,
  origin: number,
  merged: number,
  bots: boolean,
): Promise<Counted[]> => {
  const index = sql`((${bucketIndex[span.bucket](span.bucket === 'month' ? sql`month` : local)} - ${bucketNumber(span.bucket, origin)}::int) / ${merged}::int)`;
  // 月ごとの集計には人の数がないので、件数で代える。
  const rows: [number, string, number, number][] =
    span.bucket === 'month'
      ? await sql`SELECT ${index}, key, sum(count)::int, sum(count)::int FROM stats_monthly
          WHERE kind = ${kinds.stamp}::int AND month >= ${isoDay(monthOf(span.start))} AND month < ${isoDay(nextMonth(monthOf(span.end - 1)))}
          ${bots ? sql`` : sql`AND NOT is_bot`} GROUP BY 1, 2`.values()
      : await sql`SELECT ${index}, stamp_id, count(*)::int, count(DISTINCT user_id)::int FROM message_stamps
          WHERE ${during(span)} ${stampFilter({}, bots)} GROUP BY 1, 2`.values();
  return rows.map(([bucket, id, count, people]) => ({ bucket, id, count, people }));
};

export type TopPeople = { users: string[]; size: number };

// チャンネルやスタンプごとの、件数の多い人の上位と、全員の数。
export const topPeople = async (
  kind: PeopleKind,
  span: Span,
  bots: boolean,
  { stamp }: Pick<Scope, 'stamp'>,
  ids: string[],
  limit: number,
): Promise<Map<string, TopPeople>> => {
  if (ids.length === 0) return new Map();
  const [table, filter] =
    kind === 'channel' ? [sql`messages`, postFilter({}, bots)] : [sql`message_stamps`, stampFilter({ stamp }, bots)];
  const key = keyColumns[kind];
  const rows: [string, string, number][] = await sql`
    SELECT key, user_id, size FROM (
      SELECT ${key} AS key, user_id, (count(*) OVER (PARTITION BY ${key}))::int AS size,
        row_number() OVER (PARTITION BY ${key} ORDER BY count(*) DESC, user_id) AS place
      FROM ${table} WHERE ${key} = ANY(${sql.array(ids, 'uuid')}) AND ${during(span)} ${filter} GROUP BY 1, 2
    ) AS people WHERE place <= ${limit} ORDER BY key, place`.values();
  const result = new Map<string, TopPeople>();
  for (const [id, user, size] of rows) {
    const people = result.get(id) ?? { users: [], size };
    people.users.push(user);
    result.set(id, people);
  }
  return result;
};

export const linesQuery = (kind: Kind, span: SeriesSpan, bots: boolean, ids: string[]) => {
  const of = sql.array(ids, 'uuid');
  if (span.bucket === 'month') {
    return sql`SELECT key, ${bucketIndex.month(sql`month`)}, sum(count)::int FROM stats_monthly
      WHERE key = ANY(${of}) AND kind = ${kinds[kind]}::int ${bots ? sql`` : sql`AND NOT is_bot`} GROUP BY 1, 2`;
  }
  const filter = isPostKind(kind)
    ? postBots({ poster: kind === 'poster' }, bots)
    : stampBots({ giver: kind === 'giver', receiver: kind === 'receiver' }, bots);
  return sql`SELECT ${keyColumns[kind]}, ${bucketIndex[span.bucket](local)}, count(*)::int
    FROM ${isPostKind(kind) ? sql`messages` : sql`message_stamps`}
    WHERE ${keyColumns[kind]} = ANY(${of}) AND ${during(span)} ${filter} GROUP BY 1, 2`;
};

// ランキングの行に添える推移。対象ごとに、刻みごとの件数を返す。
export const sparklines = async (kind: Kind, span: SeriesSpan, bots: boolean, ids: string[]): Promise<number[][]> => {
  if (ids.length === 0) return [];
  const index = new Map(ids.map((id, position) => [id, position]));
  const lines = ids.map(() => new Array<number>(span.length).fill(0));
  const origin = bucketNumber(span.bucket, span.start);
  const rows: [string, number, number][] = await linesQuery(kind, span, bots, ids).values();
  for (const [key, bucket, count] of rows) {
    const line = lines[index.get(key) ?? -1];
    if (line && bucket - origin in line) line[bucket - origin] = count;
  }
  return lines;
};
