import { afterEach, describe, expect, mock, setSystemTime, test } from 'bun:test';
import { sleep } from 'bun';
import { memorize, memorizeWithKey, purgeCache, TTLCache } from '@/cache';

afterEach(() => setSystemTime());

describe('TTLCache', () => {
  test('更新時に削除したキャッシュを古い集計結果で上書きしない', async () => {
    const cache = new TTLCache<string, number>(60);
    const old = Promise.withResolvers<number>();
    const pending = cache.get('recap', () => old.promise);
    cache.purge();
    const fresh = cache.get('recap', async () => 2);
    old.resolve(1);
    expect(await pending).toBe(1);
    expect(await fresh).toBe(2);
    expect(await cache.get('recap', async () => 3)).toBe(2);
  });

  test('上限を指定した場合だけ古いキーを追い出す', async () => {
    const cache = new TTLCache<string, number>(60, 2);
    const load = async () => 1;
    await cache.get('a', load);
    await cache.get('b', load);
    await cache.get('c', load);
    expect(cache.list()).toEqual(['b', 'c']);
    expect(await cache.get('a', async () => 2)).toBe(2);
  });

  test('10sのTTLでキャッシュが期限切れになる', async () => {
    const fetcher = mock(async () => 'value');
    const cache = new TTLCache<string, string>(10);

    setSystemTime(new Date('2024-01-01T00:00:00Z'));
    expect(await cache.get('key', fetcher), 'value').toBe('value');
    expect(fetcher).toHaveBeenCalledTimes(1);

    setSystemTime(new Date('2024-01-01T00:00:01Z'));
    expect(await cache.get('key', fetcher), 'value').toBe('value');
    expect(fetcher).toHaveBeenCalledTimes(1);

    setSystemTime(new Date('2024-01-01T00:00:20Z'));
    expect(await cache.get('key', fetcher), 'value').toBe('value');
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  test('同一期間に二重でリクエストが飛ばない', async () => {
    const cache = new TTLCache<string, string>(10);

    const fetcher = mock(async () => {
      await sleep(100);
      return 'value';
    });

    await Promise.all([
      cache.get('key', fetcher),
      cache.get('key', fetcher),
      cache.get('key', fetcher),
      cache.get('key', fetcher),
      cache.get('key', fetcher),
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('memorize', () => {
  test('10sのTTLでキャッシュが期限切れになる', async () => {
    const fetcher = mock(async (a: number, b: number) => a + b);
    const memorized = memorize(10, fetcher);

    setSystemTime(new Date('2024-01-01T00:00:00Z'));
    expect(await memorized(1, 2)).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(1);

    setSystemTime(new Date('2024-01-01T00:00:01Z'));
    expect(await memorized(1, 2)).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(1);

    setSystemTime(new Date('2024-01-01T00:00:20Z'));
    expect(await memorized(1, 2)).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  test('同一期間に二重でリクエストが飛ばない', async () => {
    const fetcher = mock(async (a: number, b: number) => {
      await sleep(100);
      return a + b;
    });
    const memorized = memorize(10000, fetcher);

    await Promise.all([memorized(1, 2), memorized(1, 2), memorized(1, 2), memorized(1, 2), memorized(1, 2)]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe('memorizeWithKey', () => {
  test('キャッシュされる', async () => {
    const fetcher = mock(async (a: number, b: number) => a + b);
    const memorized = memorizeWithKey(10, 'key', fetcher);

    setSystemTime(new Date('2024-01-01T00:00:00Z'));
    expect(await memorized(1, 2)).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(1);

    setSystemTime(new Date('2024-01-01T00:00:01Z'));
    expect(await memorized(1, 2)).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  test('purge できる', async () => {
    const fetcher = mock(async (a: number, b: number) => a + b);
    const memorized = memorizeWithKey(10, 'key', fetcher);

    setSystemTime(new Date('2024-01-01T00:00:00Z'));
    expect(await memorized(1, 2)).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(1);

    setSystemTime(new Date('2024-01-01T00:00:01Z'));
    expect(await memorized(1, 2)).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(1);

    purgeCache('key');
    expect(await memorized(1, 2)).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
