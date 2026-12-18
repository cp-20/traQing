import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { openLocalServer } from './local';

describe.skipIf(!process.env.RECAP_DATABASE_URL)('個人recap (PostgreSQL)', () => {
  let server: Awaited<ReturnType<typeof openLocalServer>>;
  const [user, alice, bob, channel, other, x, y] = Array.from({ length: 7 }, () => crypto.randomUUID());
  const [prev, jan, feb, dec, next, reply] = Array.from({ length: 6 }, () => crypto.randomUUID());
  const query = `userId=${user}&year=2024`;
  const get = async (path: string) => {
    const response = await server.request(path);
    expect(response.status).toBe(200);
    return response.json();
  };

  beforeAll(async () => {
    server = await openLocalServer('recap_test');
    const { sql } = server;
    await sql`insert into messages (id, user_id, channel_id, content, created_at, pinned, is_bot) values
      (${prev}, ${user}, ${channel}, '前', '2023-12-31 14:59:59.999', false, false),
      (${jan}, ${user}, ${channel}, 'あ😄', '2023-12-31 15:00', false, false),
      (${feb}, ${user}, ${channel}, 'hi', '2024-02-29 14:59:59.999', false, false),
      (${dec}, ${user}, ${other}, 'abcd', '2024-12-31 14:59:59.999', false, false),
      (${next}, ${user}, ${other}, '次', '2024-12-31 15:00', false, false),
      (${reply}, ${alice}, ${other}, '0123456789', '2024-02-29 15:00', false, false)`;
    await sql`insert into message_stamps (user_id, stamp_id, message_id, message_user_id, channel_id, count, created_at, is_bot, is_bot_message) values
      (${user}, ${x}, ${prev}, ${user}, ${channel}, 4, '2023-12-31 14:59:59.999', false, false),
      (${alice}, ${x}, ${jan}, ${user}, ${channel}, 5, '2023-12-31 15:00', false, false),
      (${bob}, ${x}, ${jan}, ${user}, ${channel}, 2, '2024-01-01', false, false),
      (${alice}, ${y}, ${jan}, ${user}, ${channel}, 1, '2024-02-29', false, false),
      (${user}, ${x}, ${reply}, ${alice}, ${other}, 3, '2024-02-29 15:00', false, false),
      (${user}, ${y}, ${reply}, ${alice}, ${other}, 1, '2024-03-01', false, false),
      (${user}, ${x}, ${dec}, ${user}, ${other}, 1, '2024-12-31 14:59:59.999', false, false),
      (${alice}, ${y}, ${dec}, ${user}, ${other}, 1, '2024-12-31 15:00', false, false)`;
  });

  afterAll(async () => {
    if (!server) return;
    const { sql } = server;
    try {
      await sql`delete from message_stamps where message_id in ${sql([prev, jan, feb, dec, next, reply])}`;
      await sql`delete from messages where id in ${sql([prev, jan, feb, dec, next, reply])}`;
    } finally {
      await server.close();
    }
  });

  test('日本時間の年初を含み翌年を除く。連打は1件、文字数はPostgreSQLのlengthで数える', async () => {
    const data = await get(`/recap?${query}`);
    expect(data.current).toEqual({ messages: 3, characters: 8, given: 3, received: 4 });
    expect(data.previous).toEqual({ messages: 1, characters: 1, given: 1, received: 1 });
    expect(data.days).toHaveLength(366);
    expect(data.days[0]).toBe(1);
    expect(data.days[59]).toBe(1);
    expect(data.days[365]).toBe(1);
    expect(data.hours).toHaveLength(24);
    expect(data.hours[0]).toBe(1);
    expect(data.hours[23]).toBe(2);
    expect(data.givenMonths).toEqual([0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(data.receivedMonths).toEqual([2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    expect(data.channels).toEqual([
      { channel, count: 2 },
      { channel: other, count: 1 },
    ]);
    expect(data.stampChannels).toEqual([{ channel: other, count: 3 }]);
    expect(data.givenStamps).toEqual([
      { stamp: x, count: 2 },
      { stamp: y, count: 1 },
    ]);
    expect(data.receivedStamps).toEqual([
      { stamp: x, count: 3 },
      { stamp: y, count: 1 },
    ]);
    expect(data.highlights).toEqual([
      { message: jan, count: 3 },
      { message: dec, count: 1 },
    ]);
  });

  test('全体での順位と、スタンプごとの利用者・受取人の平均に対する倍率', async () => {
    const data = await get(`/recap/comparison?${query}`);
    expect(data.ranks).toEqual({ messages: 1, characters: 2, given: 1, received: 1 });
    expect(data.givenStamps[0]).toEqual({ stamp: x, count: 2, ratio: 1.5 });
    expect(data.receivedStamps[0]).toEqual({ stamp: x, count: 3, ratio: 1.5 });
    const other = await get(`/recap/comparison?userId=${alice}&year=2024`);
    expect(other.ranks).toEqual({ messages: 2, characters: 1, given: 2, received: 2 });
    const onlyGiven = await get(`/recap/comparison?userId=${bob}&year=2024`);
    expect(onlyGiven.ranks).toEqual({ messages: null, characters: null, given: 3, received: null });
  });

  test('スタンプを指定した注目投稿も同じ期間・本人の投稿に限る', async () => {
    expect(await get(`/recap/highlights?${query}&stampId=${y}`)).toEqual([{ message: jan, count: 1 }]);
  });

  test('年・ユーザーをまたいでキャッシュが混ざらず、投稿のない年も扱える', async () => {
    const otherYear = await get(`/recap?userId=${user}&year=2025`);
    expect(otherYear.days).toHaveLength(365);
    expect(otherYear.current.messages).toBe(1);
    expect(otherYear.previous.messages).toBe(3);
    const empty = await get(`/recap?userId=${crypto.randomUUID()}&year=2024`);
    expect(empty.current).toEqual({ messages: 0, characters: 0, given: 0, received: 0 });
    expect(empty.channels).toEqual([]);
    expect(empty.highlights).toEqual([]);
    const onlyStamps = await get(`/recap?userId=${bob}&year=2024`);
    expect(onlyStamps.current).toEqual({ messages: 0, characters: 0, given: 1, received: 0 });
  });

  test('不正な年やIDは集計前に拒否する', async () => {
    for (const path of [
      `/recap?userId=${user}&year=2024a`,
      '/recap?userId=no&year=2024',
      `/recap/comparison?userId=${user}&year=0000`,
      `/recap/highlights?${query}&stampId=no`,
      `/recap/highlights?${query}`,
    ]) {
      expect((await server.request(path)).status).toBe(400);
    }
  });

  test('キャッシュ削除APIで個人集計、平均、注目投稿をまとめて更新できる', async () => {
    const { sql } = server;
    const recap = `/recap?${query}`;
    const comparison = `/recap/comparison?${query}`;
    const highlights = `/recap/highlights?${query}&stampId=${x}`;
    const original = await get(recap);
    const { receivedStamps } = await get(comparison);
    const items = await get(highlights);
    await sql`insert into message_stamps (user_id, stamp_id, message_id, message_user_id, channel_id, count, created_at, is_bot, is_bot_message)
      values (${bob}, ${x}, ${feb}, ${user}, ${channel}, 1, '2024-02-29 15:00', false, false)`;
    try {
      expect(await get(recap)).toEqual(original);
      expect(await get(highlights)).toEqual(items);
      const cleared = await server.request('/caches', { method: 'DELETE', headers: { 'X-Secret-Key': 'test' } });
      expect(cleared.status).toBe(204);
      expect((await get(recap)).current.received).toBe(5);
      expect((await get(highlights)).length).toBe(items.length + 1);
      const updated = (await get(comparison)).receivedStamps[0];
      expect(updated.ratio).not.toBe(receivedStamps[0].ratio);
      expect(updated.ratio).toBe(4 / (5 / 2));
    } finally {
      await sql`delete from message_stamps where message_id = ${feb} and user_id = ${bob} and stamp_id = ${x}`;
      server.forgotCaches();
    }
  });

  test('Playgroundの既存の絞り込み・全期間ランキングと同時に使える', async () => {
    expect(await get(`/messages?userId=${user}&target=count&groupBy=channel&limit=1`)).toEqual([{ channel, count: 3 }]);
    expect(await get(`/stamps?userId=${user}&groupBy=stamp&limit=1`)).toEqual([{ stamp: x, count: 3 }]);
    for (const route of ['messages', 'channel-messages', 'stamp', 'channel-stamps', 'gave-stamps', 'received-stamps']) {
      expect(Array.isArray(await get(`/${route}-ranking`))).toBe(true);
    }
  });
});
