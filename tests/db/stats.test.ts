import { beforeAll, describe, expect, test } from 'bun:test';
import { DAY, dayFrom, dayOf, HOUR, startOfDay } from '@/shared/time';
import { createRandom, idOf } from '../support/world';
import { now, prepare } from './setup';

const { sql, world } = await prepare('stats');
const { syncMessages } = await import('@/server/sync/messages');
const { allMonths, kinds, rebuildMonths } = await import('@/server/db/rollup');
const stats = await import('@/server/db/stats');
const { queryRaw } = await import('@/server/db/raw');
const { yearActivity, stampMeans } = await import('@/server/db/recap');
type Kind = keyof typeof kinds;
type Scope = Parameters<typeof stats.countBy>[3];

beforeAll(async () => {
  await syncMessages({ before: now + 1 });
  await rebuildMonths(await allMonths());
});

// SQLを使わずに、元のデータをそのまま数えた結果。
const bots = new Set(world.users.filter(({ bot }) => bot).map(({ id }) => id));
const posts = world.messages.map((message) => ({
  id: message.id,
  at: Date.parse(message.createdAt),
  poster: message.userId,
  channel: message.channelId,
  // PostgreSQLのlengthと同じく、符号位置の数で数える。
  chars: [...message.content].length,
  bot: bots.has(message.userId),
}));
const stamps = world.messages.flatMap((message) =>
  message.stamps.map((stamp) => ({
    at: Date.parse(stamp.createdAt),
    postedAt: Date.parse(message.createdAt),
    message: message.id,
    giver: stamp.userId,
    receiver: message.userId,
    channel: message.channelId,
    stampChannel: message.channelId,
    stamp: stamp.stampId,
    bot: bots.has(stamp.userId) || bots.has(message.userId),
  })),
);
type Post = (typeof posts)[number];
type Stamp = (typeof stamps)[number];

const within = ({ at }: { at: number }, { start, end }: { start: number; end: number }) => at >= start && at < end;
const matches = (item: Post | Stamp, scope: NonNullable<Scope>, withBots: boolean) => {
  const wanted: [string | undefined, string | undefined][] =
    'giver' in item
      ? [
          [scope.giver, item.giver],
          [scope.receiver, item.receiver],
          [scope.channel, item.channel],
          [scope.stamp, item.stamp],
        ]
      : [
          [scope.user, item.poster],
          [scope.channel, item.channel],
        ];
  return (withBots || !item.bot) && wanted.every(([expected, actual]) => expected === undefined || expected === actual);
};
const tally = (keys: string[]) => {
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...counts].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
};
const itemsOf = (kind: Kind) => (kind === 'poster' || kind === 'channel' ? posts : stamps);
const keyOf = (kind: Kind) => (item: Post | Stamp) => (item as unknown as Record<string, string>)[kind] ?? '';

const today = dayOf(now);
const day = (value: number) => startOfDay(value);
const spans = {
  過去30日: { start: day(today - 29), end: day(today + 1) },
  過去1年: { start: day(today - 364), end: day(today + 1) },
  '1か月ちょうど': { start: day(dayFrom(2026, 10, 1)), end: day(dayFrom(2026, 11, 1)) },
  月の途中から途中: { start: day(dayFrom(2026, 7, 11)), end: day(dayFrom(2026, 11, 4)) },
  年をまたぐ: { start: day(dayFrom(2025, 12, 1)), end: day(dayFrom(2026, 2, 1)) },
  月をまたぐ数日: { start: day(dayFrom(2026, 8, 30)), end: day(dayFrom(2026, 9, 3)) },
  '1日': { start: day(today - 3), end: day(today - 2) },
  全期間: { start: day(dayFrom(2020, 1, 1)), end: day(today + 1) },
  記録のない期間: { start: day(dayFrom(2021, 1, 1)), end: day(dayFrom(2021, 6, 1)) },
};

describe.each(Object.entries(spans))('%s', (_, span) => {
  test.each([true, false])('対象ごとの件数が、総当たりで数えた結果と一致する (Botを含める: %p)', async (withBots) => {
    for (const kind of Object.keys(kinds) as Kind[]) {
      const hits = itemsOf(kind).filter((item) => within(item, span) && matches(item, {}, withBots));
      const result = await stats.countBy(kind, span, withBots);
      expect([kind, result.keys.map((key, index) => [key, result.counts[index]])]).toEqual([
        kind,
        tally(hits.map(keyOf(kind))),
      ]);
      expect(result.total).toBe(hits.length);
      if (kind === 'poster') {
        const chars = result.chars.reduce((sum, value) => sum + value, 0);
        expect(chars).toBe((hits as Post[]).reduce((sum, item) => sum + item.chars, 0));
      }
    }
  });

  test.each([true, false])('全体の推移と曜日の分布が一致する (Botを含める: %p)', async (withBots) => {
    const length = Math.round((span.end - span.start) / DAY);
    const result = await stats.overview({ ...span, bucket: 'day', length }, withBots);
    for (const [name, source] of [
      ['posts', posts],
      ['stamps', stamps],
    ] as const) {
      const hits = source.filter((item: Post | Stamp) => within(item, span) && matches(item, {}, withBots));
      const days = new Array<number>(length).fill(0);
      const week = new Array<number>(168).fill(0);
      for (const { at } of hits) {
        const index = dayOf(at) - dayOf(span.start);
        days[index] = (days[index] ?? 0) + 1;
        const local = new Date(at + 9 * HOUR);
        const slot = local.getUTCDay() * 24 + local.getUTCHours();
        week[slot] = (week[slot] ?? 0) + 1;
      }
      expect([name, result[name]]).toEqual([name, { counts: days, week, total: hits.length }]);
    }
  });

  test.each([true, false])('スタンプの多い投稿が一致する (Botを含める: %p)', async (withBots) => {
    const inside = stamps.filter((item) => item.postedAt >= span.start && item.postedAt < span.end);
    const expected = tally(inside.filter((item) => matches(item, {}, withBots)).map(({ message }) => message)).slice(
      0,
      100,
    );
    const { ids, counts } = await stats.topPosts(span, withBots);
    expect(ids.map((id, index) => [id, counts[index]])).toEqual(expected);
  });
});

test('対象を絞り込んだ件数・推移・上位の投稿が、総当たりで数えた結果と一致する', async () => {
  const random = createRandom(3);
  const pick = (kind: 'user' | 'channel' | 'stamp', limit: number) => idOf(kind, Math.floor(random() * limit));
  const scopes = Array.from({ length: 12 }, () => [
    { user: pick('user', 12) },
    { giver: pick('user', 12) },
    { receiver: pick('user', 12) },
    { channel: pick('channel', 11) },
    { stamp: pick('stamp', 14) },
    { giver: pick('user', 6), receiver: pick('user', 6) },
    { channel: pick('channel', 6), stamp: pick('stamp', 6) },
  ]).flat();
  const names = Object.keys(spans) as (keyof typeof spans)[];
  await Promise.all(
    scopes.map(async (scope, index) => {
      const span = spans[names[index % names.length] ?? '過去30日'];
      const withBots = index % 2 === 0;
      const label = JSON.stringify({ scope, span, withBots });
      const source = 'user' in scope ? posts : stamps;
      const hits = source.filter((item: Post | Stamp) => within(item, span) && matches(item, scope, withBots));
      const kind = 'user' in scope ? 'channel' : 'stamp';
      const counted = await stats.countBy(kind, span, withBots, scope);
      expect([label, counted.keys.map((key, at) => [key, counted.counts[at]])]).toEqual([
        label,
        tally(hits.map(keyOf(kind))),
      ]);

      const length = Math.round((span.end - span.start) / DAY);
      const series = await stats['user' in scope ? 'postSeries' : 'stampSeries'](
        { ...span, bucket: 'day', length },
        withBots,
        scope,
      );
      const days = new Array<number>(length).fill(0);
      for (const { at } of hits) days[dayOf(at) - dayOf(span.start)]!++;
      expect([label, series.counts, series.total]).toEqual([label, days, hits.length]);

      if ('user' in scope) return;
      const inside = stamps.filter(
        (item) => item.postedAt >= span.start && item.postedAt < span.end && matches(item, scope, withBots),
      );
      const top = await stats.topPosts(span, withBots, scope);
      expect([label, top.ids.map((id, at) => [id, top.counts[at]])]).toEqual([
        label,
        tally(inside.map(({ message }) => message)).slice(0, 100),
      ]);
    }),
  );
});

test('月ごと・時間ごとの推移も一致する', async () => {
  const year = { start: day(dayFrom(2026, 1, 1)), end: day(dayFrom(2027, 1, 1)) };
  const monthly = await stats.overview({ ...year, bucket: 'month', length: 12 }, true);
  const months = new Array<number>(12).fill(0);
  for (const { at } of posts.filter((item) => within(item, year))) months[new Date(at + 9 * HOUR).getUTCMonth()]!++;
  expect(monthly.posts.counts).toEqual(months);

  const span = { start: Math.floor(now / HOUR) * HOUR - 23 * HOUR, end: Math.floor(now / HOUR) * HOUR + HOUR };
  const hourly = await stats.overview({ ...span, bucket: 'hour', length: 24 }, true);
  const hours = new Array<number>(24).fill(0);
  for (const { at } of posts.filter((item) => within(item, span))) hours[Math.floor((at - span.start) / HOUR)]!++;
  expect(hourly.posts.counts).toEqual(hours);
});

test('正時に揃わない期間の合計も一致する', async () => {
  for (const withBots of [true, false]) {
    const span = { start: day(today - 59), end: now - 30 * DAY + 1234 };
    const inside = posts.filter((item) => within(item, span) && matches(item, {}, withBots));
    expect(await stats.totals(span, withBots)).toEqual({
      posts: inside.length,
      stamps: stamps.filter((item) => within(item, span) && matches(item, {}, withBots)).length,
      chars: inside.reduce((sum, { chars }) => sum + chars, 0),
    });
  }
});

test.each([true, false])('順位に添える推移が一致する (Botを含める: %p)', async (withBots) => {
  for (const kind of Object.keys(kinds) as Kind[]) {
    for (const [bucket, span, length] of [
      ['day', spans['過去30日'], 30],
      ['month', { start: day(dayFrom(2026, 1, 1)), end: day(dayFrom(2027, 1, 1)) }, 12],
    ] as const) {
      const hits = itemsOf(kind).filter((item) => within(item, span) && matches(item, {}, withBots));
      const ids = tally(hits.map(keyOf(kind)))
        .slice(0, 5)
        .map(([key]) => key);
      const expected = ids.map((id) => {
        const line = new Array<number>(length).fill(0);
        for (const item of hits) {
          if (keyOf(kind)(item) !== id) continue;
          line[bucket === 'day' ? dayOf(item.at) - dayOf(span.start) : new Date(item.at + 9 * HOUR).getUTCMonth()]!++;
        }
        return line;
      });
      expect([kind, await stats.sparklines(kind, { ...span, bucket, length }, withBots, ids)]).toEqual([
        kind,
        expected,
      ]);
    }
  }
});

test('チャンネルごとの、件数の多い人と全員の数が一致する', async () => {
  const limit = 3;
  for (const span of Object.values(spans))
    for (const withBots of [true, false])
      for (const [kind, person, scope] of [
        ['channel', 'poster', {}],
        ['stampChannel', 'giver', {}],
        ['stampChannel', 'giver', { stamp: idOf('stamp', 0) }],
      ] as const) {
        const hits = itemsOf(kind).filter((item) => within(item, span) && matches(item, scope, withBots));
        const ids = tally(hits.map(keyOf(kind))).map(([key]) => key);
        const expected = ids.map((id) => {
          const people = tally(hits.filter((item) => keyOf(kind)(item) === id).map(keyOf(person)));
          return [id, { users: people.slice(0, limit).map(([user]) => user), size: people.length }];
        });
        const top = await stats.topPeople(kind, span, withBots, scope, ids, limit);
        expect([kind, ids.map((id) => [id, top.get(id)])]).toEqual([kind, expected]);
        expect(top.size).toBe(ids.length);
      }
  expect(await stats.topPeople('channel', spans.過去30日, true, {}, [], limit)).toEqual(new Map());
});

test('振り返りの日別・時刻別・月別の件数が一致する', async () => {
  const id = idOf('user', 1);
  const span = { start: day(dayFrom(2026, 1, 1)), end: day(dayFrom(2027, 1, 1)) };
  const mine = posts.filter((item) => item.poster === id && within(item, span));
  const activity = await yearActivity(id, 2026);
  const days = new Array<number>(365).fill(0);
  const hours = new Array<number>(24).fill(0);
  for (const { at } of mine) {
    days[dayOf(at) - dayOf(span.start)]!++;
    hours[new Date(at + 9 * HOUR).getUTCHours()]!++;
  }
  expect(activity.days).toEqual(days);
  expect(activity.hours).toEqual(hours);
  const months = (kind: 'giver' | 'receiver') => {
    const counts = new Array<number>(12).fill(0);
    for (const item of stamps.filter((item) => item[kind] === id && within(item, span))) {
      counts[new Date(item.at + 9 * HOUR).getUTCMonth()]!++;
    }
    return counts;
  };
  expect(activity.givenMonths).toEqual(months('giver'));
  expect(activity.receivedMonths).toEqual(months('receiver'));

  const stamp = idOf('stamp', 0);
  const used = stamps.filter((item) => item.stamp === stamp && within(item, span));
  const means = await stampMeans(2026);
  for (const [direction, person] of [
    ['given', 'giver'],
    ['received', 'receiver'],
  ] as const) {
    const people = new Set(used.map((item) => item[person]));
    expect(means[direction].get(stamp)).toBeCloseTo(used.length / people.size);
  }
});

describe('外部のスクリプトが使う集計', () => {
  const range = { after: '2026-10-05T03:00:00Z', before: '2026-12-01T00:00:00Z' };
  const span = { start: Date.parse(range.after) + 1, end: Date.parse(range.before) };

  test('isBotは、投稿者がBotかどうかで絞り込む', async () => {
    for (const isBot of [true, false]) {
      const [messages] = await queryRaw('messages', { ...range, isBot });
      expect(messages?.count).toBe(posts.filter((item) => within(item, span) && item.bot === isBot).length);
      const [given] = await queryRaw('stamps', { ...range, isBot });
      expect(given?.count).toBe(
        stamps.filter((item) => within(item, span) && bots.has(item.receiver) === isBot).length,
      );
    }
  });

  test('日・月・時刻は日本時間で区切る', async () => {
    const rows = await queryRaw('messages', { ...range, groupBy: 'day', orderBy: 'date', order: 'asc' });
    const expected = tally(
      posts.filter((item) => within(item, span)).map(({ at }) => new Date(at + 9 * HOUR).toISOString().slice(0, 10)),
    ).sort(([a], [b]) => (a < b ? -1 : 1));
    expect(rows).toEqual(expected.map(([key, count]) => ({ day: key, count })));
  });

  test('並び順とページ送りが効く', async () => {
    const all = await queryRaw('stamps', { groupBy: 'stamp' });
    expect(all.map(({ count }) => count)).toEqual(tally(stamps.map(({ stamp }) => stamp)).map(([, count]) => count));
    expect(await queryRaw('stamps', { groupBy: 'stamp', limit: 3, offset: 2 })).toEqual(all.slice(2, 5));
    const [sum] = await queryRaw('messages', { target: 'contentSum' });
    expect(sum).toEqual({ contentSum: posts.reduce((total, { chars }) => total + chars, 0) });
  });
});

test('実行計画に関わる設定が、サーバーの設定によらず接続に付く', async () => {
  const [row] = await sql`SELECT current_setting('random_page_cost')::float8 AS cost, current_setting('jit') AS jit,
    current_setting('plan_cache_mode') AS plan`;
  expect(row).toEqual({ cost: 1.1, jit: 'off', plan: 'force_custom_plan' });
});

test('対象を絞り込む集計は、表本体を読まずに索引だけで済む', async () => {
  const id = idOf('user', 1);
  const span = { ...spans['過去30日'], bucket: 'day' as const, length: 30 };
  const channel = idOf('channel', 0);
  const stamp = idOf('stamp', 0);
  const queries = {
    ユーザーの投稿: stats.seriesQuery('messages', span, true, { user: id }),
    'ユーザーの投稿 (Botを除く)': stats.seriesQuery('messages', span, false, { user: id }),
    ユーザーのチャンネル: stats.scopedCounts('channel', span, { user: id }, false),
    つけたスタンプの推移: stats.seriesQuery('stamps', span, false, { giver: id }),
    つけたスタンプ: stats.scopedCounts('stamp', span, { giver: id }, false),
    スタンプをつけた相手: stats.scopedCounts('receiver', span, { giver: id }, false),
    もらったスタンプの推移: stats.seriesQuery('stamps', span, false, { receiver: id }),
    もらったスタンプ: stats.scopedCounts('stamp', span, { receiver: id }, false),
    チャンネルの投稿: stats.seriesQuery('messages', span, false, { channel }),
    チャンネルに投稿した人: stats.scopedCounts('poster', span, { channel }, false),
    チャンネルのスタンプ: stats.scopedCounts('stamp', span, { channel }, false),
    スタンプの推移: stats.seriesQuery('stamps', span, false, { stamp }),
    スタンプをつけた人: stats.scopedCounts('giver', span, { stamp }, false),
    スタンプのチャンネル: stats.scopedCounts('stampChannel', span, { stamp }, false),
    ...Object.fromEntries(
      (Object.keys(kinds) as Kind[]).map((kind) => [
        `${kind}の順位に添える推移`,
        stats.linesQuery(kind, span, false, [id]),
      ]),
    ),
  };
  const plans = await sql.begin(async (tx) => {
    // 本番と同じく、ほとんどの行が確定していて、順に読むより索引のほうが速い状態にする。
    // VACUUMでは、同時に動くほかの処理によって結果が変わる。
    await tx`ANALYZE messages, message_stamps`;
    await tx`UPDATE pg_class SET relallvisible = relpages WHERE relname IN ('messages', 'message_stamps')`;
    await tx`SET LOCAL enable_seqscan = off`;
    await tx`SET LOCAL enable_bitmapscan = off`;
    const result: [string, string[]][] = [];
    for (const [name, query] of Object.entries(queries)) {
      const rows: { 'QUERY PLAN': string }[] = await tx`EXPLAIN ${query}`;
      const scans = rows.map((row) => row['QUERY PLAN'].match(/(Index Only|Index|Seq|Bitmap \w+) Scan/)?.[0]);
      result.push([name, scans.filter((scan) => scan !== undefined)]);
    }
    return result;
  });
  expect(plans).toEqual(Object.keys(queries).map((name) => [name, ['Index Only Scan']]));
});
