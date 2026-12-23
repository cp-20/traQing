import { afterEach, describe, expect, setSystemTime, test } from 'bun:test';
import { Cache } from '@/server/cache';

afterEach(() => {
  setSystemTime();
});

const counter = () => {
  let count = 0;
  return { load: async () => ++count, count: () => count };
};

describe('結果のキャッシュ', () => {
  test('同じ鍵の処理は、同時に来ても1回だけ動かす', async () => {
    const cache = new Cache<number>({ maxEntries: 10 });
    const { load, count } = counter();
    expect(await Promise.all([cache.get('a', load), cache.get('a', load), cache.get('a', load)])).toEqual([1, 1, 1]);
    expect(await cache.get('a', load)).toBe(1);
    expect(count()).toBe(1);
  });

  test('失敗は覚えず、次の呼び出しでやり直す', async () => {
    const cache = new Cache<number>({ maxEntries: 10 });
    expect(await cache.get('a', () => Promise.reject(new Error('失敗'))).catch(() => 'error')).toBe('error');
    expect(await cache.get('a', async () => 2)).toBe(2);
  });

  test('期限が切れたら古い値をすぐ返し、裏で取り直す', async () => {
    const cache = new Cache<number>({ ttl: 60, maxEntries: 10 });
    const { load, count } = counter();
    setSystemTime(new Date('2026-01-01T00:00:00Z'));
    await cache.get('a', load);
    setSystemTime(new Date('2026-01-01T00:01:01Z'));
    expect(await cache.get('a', load)).toBe(1);
    expect(count()).toBe(2);
    await Bun.sleep(0);
    expect(await cache.get('a', load)).toBe(2);
    expect(count()).toBe(2);
  });

  test('取り直しに失敗しても古い値を返し続け、続けては問い合わせない', async () => {
    const cache = new Cache<number>({ ttl: 60, maxEntries: 10 });
    setSystemTime(new Date('2026-01-01T00:00:00Z'));
    await cache.get('a', async () => 1);
    setSystemTime(new Date('2026-01-01T01:00:00Z'));
    let attempts = 0;
    const fail = () => {
      attempts++;
      return Promise.reject(new Error('失敗'));
    };
    for (let index = 0; index < 5; index++) {
      expect(await cache.get('a', fail)).toBe(1);
      await Bun.sleep(0);
    }
    expect(attempts).toBe(1);
    setSystemTime(new Date('2026-01-01T01:00:11Z'));
    await cache.get('a', fail);
    expect(attempts).toBe(2);
  });

  test('上限を超えたら、しばらく使っていないものから消す', async () => {
    const cache = new Cache<string>({ maxEntries: 2 });
    cache.set('a', 'a');
    cache.set('b', 'b');
    await cache.get('a', async () => '使わない');
    cache.set('c', 'c');
    expect([cache.peek('a'), cache.peek('b'), cache.peek('c'), cache.size]).toEqual(['a', undefined, 'c', 2]);
  });

  test('処理中に消したら、消す前のデータから作った値を残さない', async () => {
    const cache = new Cache<string>({ maxEntries: 10 });
    const { promise, resolve } = Promise.withResolvers<string>();
    const pending = cache.get('a', () => promise);
    cache.clear();
    resolve('古い');
    expect(await pending).toBe('古い');
    expect(cache.peek('a')).toBeUndefined();
    expect(await cache.get('a', async () => '新しい')).toBe('新しい');
  });
});
