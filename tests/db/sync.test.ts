import { describe, expect, test } from 'bun:test';
import { createWorld, idOf } from '../support/world';
import { now, prepare } from './setup';

const world = createWorld({ now, size: 700, days: 60 });
const { sql, fake } = await prepare('sync', world);
const { syncMessages, storeMessages, withRetry } = await import('@/server/sync/messages');
const { syncOnce } = await import('@/server/sync');
const { syncRelations } = await import('@/server/sync/relations');
const { monthOf, readState, rebuildMonths } = await import('@/server/db/rollup');
const { TraqError } = await import('@/server/traq/client');

const month = (year: number, value: number) => monthOf(Date.UTC(year, value - 1, 15));
const stored = async () => {
  const [row] =
    await sql`SELECT (SELECT count(*)::int FROM messages) AS posts, (SELECT count(*)::int FROM message_stamps) AS stamps`;
  return row as { posts: number; stamps: number };
};
const expected = () => ({
  posts: world.messages.length,
  stamps: world.messages.reduce((sum, { stamps }) => sum + stamps.length, 0),
});
const edit = (index: number) => {
  const message = world.messages[index];
  if (!message) throw new Error('投稿がありません');
  return message;
};

test('すべての投稿とスタンプを、漏れなく取り込む', async () => {
  await syncMessages({ before: now + 1 });
  expect(await stored()).toEqual(expected());
  const sample = edit(30);
  const [row] = await sql`SELECT user_id, channel_id, content, created_at FROM messages WHERE id = ${sample.id}`;
  expect(row).toEqual({
    user_id: sample.userId,
    channel_id: sample.channelId,
    content: sample.content,
    created_at: new Date(sample.createdAt),
  });
});

test('同じ内容をもう一度取り込んでも、何も変わらない', async () => {
  expect(await syncMessages({ before: now + 1 })).toEqual(new Set());
  expect(await stored()).toEqual(expected());
});

test('同じ時刻の投稿がページの境目で分かれても、漏らさない', async () => {
  // 1ページは100件。99件目から102件目を同じ時刻にする。
  const before = world.messages.map(({ createdAt }) => createdAt);
  for (const index of [98, 99, 100, 101]) edit(index).createdAt = before[98] ?? '';
  await sql`TRUNCATE messages, message_stamps`;
  await syncMessages({ before: now + 1 });
  expect(await stored()).toEqual(expected());
  for (const [index, value] of before.entries()) edit(index).createdAt = value;
  await sql`TRUNCATE messages, message_stamps`;
  await syncMessages({ before: now + 1 });
});

test('編集・スタンプの追加と取り消し・回数の変更を反映し、変わった月だけを返す', async () => {
  const target = world.messages.find(({ stamps, createdAt }) => stamps.length > 2 && createdAt.startsWith('2026-11-1'));
  if (!target) throw new Error('対象の投稿がありません');
  const original = structuredClone(target);
  target.content = '書き直しました';
  const [removed, changed] = target.stamps;
  target.stamps.shift();
  if (changed) changed.count += 5;
  target.stamps.push({
    userId: idOf('user', 9),
    stampId: idOf('stamp', 13),
    count: 1,
    createdAt: '2026-12-02T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
  });
  const months = await syncMessages({ before: now + 1 });
  // スタンプは12月に、投稿は11月についたので、両方の集計が変わる。
  expect(months).toEqual(new Set([month(2026, 11), month(2026, 12)]));
  const [post] = await sql`SELECT content FROM messages WHERE id = ${target.id}`;
  expect(post.content).toBe('書き直しました');
  const rows: { user_id: string; stamp_id: string; count: number }[] =
    await sql`SELECT user_id, stamp_id, count FROM message_stamps WHERE message_id = ${target.id}`;
  const keys = rows.map((row) => `${row.user_id} ${row.stamp_id} ${row.count}`).sort();
  expect(keys).toEqual(target.stamps.map((stamp) => `${stamp.userId} ${stamp.stampId} ${stamp.count}`).sort());
  expect(keys).not.toContain(`${removed?.userId} ${removed?.stampId} ${removed?.count}`);
  Object.assign(target, original);
  await syncMessages({ before: now + 1 });
});

test('PostgreSQLに保存できない文字があっても止まらない', async () => {
  const target = edit(0);
  await storeMessages([{ ...target, content: 'a\u0000b' }], () => false);
  const [row] = await sql`SELECT content FROM messages WHERE id = ${target.id}`;
  expect(row.content).toBe('ab');
});

test('Botかどうかを、投稿者とスタンプをつけた人のそれぞれについて記録する', async () => {
  const bots = new Set(world.users.filter(({ bot }) => bot).map(({ id }) => id));
  const rows: { user_id: string; message_user_id: string; is_bot: boolean; is_bot_message: boolean }[] =
    await sql`SELECT DISTINCT user_id, message_user_id, is_bot, is_bot_message FROM message_stamps`;
  expect(rows.length).toBeGreaterThan(20);
  for (const row of rows) {
    expect([row.is_bot, row.is_bot_message]).toEqual([bots.has(row.message_user_id), bots.has(row.user_id)]);
  }
});

describe('同期の実行', () => {
  test('終わると、集計の版と時刻を更新する', async () => {
    const before = await readState();
    expect(await syncOnce('all')).toBe(true);
    const after = await readState();
    expect(after?.version).not.toBe(before?.version ?? '');
    expect(after?.syncedAt).toBeGreaterThan(before?.syncedAt ?? 0);
  });

  test('同時に動かしても、1つだけが動く', async () => {
    const results = await Promise.all([syncOnce('recent'), syncOnce('recent'), syncOnce('recent')]);
    expect(results.filter(Boolean)).toHaveLength(1);
    // 終わったあとは、また動かせる。
    expect(await syncOnce('recent')).toBe(true);
  });

  test('しばらく止まっていても、最後に取り込んだ投稿から追いつく', async () => {
    const boundary = new Date(now - 10 * 24 * 3_600_000);
    await sql`DELETE FROM message_stamps USING messages WHERE message_id = messages.id AND messages.created_at > ${boundary}`;
    await sql`DELETE FROM messages WHERE created_at > ${boundary}`;
    fake.requests.length = 0;
    await syncOnce('recent');
    expect((await stored()).posts).toBe(expected().posts);
    // 全件を取り直してはいない。
    const pages = fake.requests.filter((request) => request === 'GET /messages').length;
    expect(pages).toBeLessThan(Math.ceil(world.messages.length / 100));
  });

  test('途中で失敗しても集計は壊れず、次の回でやり直せる', async () => {
    fake.failures.set('/messages', 403);
    await expect(syncOnce('all')).rejects.toBeInstanceOf(TraqError);
    fake.failures.clear();
    expect(await syncOnce('all')).toBe(true);
    expect((await stored()).posts).toBe(expected().posts);
  });
});

test('一時的な失敗だけを、決めた回数までやり直す', async () => {
  const attempts = async (status: number) => {
    let count = 0;
    const request = () => {
      count++;
      return Promise.reject(new TraqError(status, '/messages'));
    };
    await withRetry(request, [0, 0, 0]).catch(() => undefined);
    return count;
  };
  expect(await attempts(503)).toBe(4);
  expect(await attempts(429)).toBe(4);
  expect(await attempts(401)).toBe(1);
});

test('グループ・タグ・購読を、今の状態に置き換える', async () => {
  const count = async () => {
    const [row] = await sql`SELECT (SELECT count(*)::int FROM user_group_relations) AS members,
      (SELECT count(*)::int FROM tags) AS tags, (SELECT count(*)::int FROM channel_subscriptions) AS subscriptions`;
    return row;
  };
  const current = () => ({
    members: world.groups.reduce((sum, { members }) => sum + members.length, 0),
    tags: [...world.tags.values()].flat().length,
    subscriptions: [...world.subscribers.values()].flat().length,
  });
  await syncRelations(() => undefined, 0);
  expect(await count()).toEqual(current());
  world.tags.set(idOf('user', 0), ['アルゴリズム']);
  world.subscribers.set(idOf('channel', 0), []);
  await syncRelations(() => undefined, 0);
  expect(await count()).toEqual(current());
});

test('集計を何度作り直しても、同じ結果になる', async () => {
  const read = () => sql`SELECT * FROM stats_monthly ORDER BY kind, month, key, is_bot`.values();
  const months = [month(2026, 10), month(2026, 11), month(2026, 12)];
  await rebuildMonths(months);
  const first = await read();
  expect(first.length).toBeGreaterThan(50);
  await rebuildMonths(months);
  await rebuildMonths([month(2026, 11)]);
  expect(await read()).toEqual(first);
});
