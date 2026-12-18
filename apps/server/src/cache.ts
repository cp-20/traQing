type CacheValue<T> = {
  value: T;
  expiresAt: number;
};

export class TTLCache<K, V> {
  private cache: Map<K, CacheValue<V>> = new Map();
  private pending: Map<K, Promise<V>> = new Map();

  constructor(
    private ttl: number,
    private maxEntries = Number.POSITIVE_INFINITY,
  ) {}

  private setCache(key: K, value: V) {
    if (this.maxEntries <= 0) return;
    if (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(key, { value, expiresAt: Date.now() + this.ttl * 1000 });
  }

  async get(key: K, fetcher: () => Promise<V>): Promise<V> {
    const cached = this.cache.get(key);
    if (cached && Date.now() <= cached.expiresAt) return cached.value;
    if (cached) this.cache.delete(key);

    const pending = this.pending.get(key);
    if (pending) return pending;

    const request = fetcher();
    this.pending.set(key, request);
    try {
      const value = await request;
      // 集計中にpurgeされた場合は、更新前の結果を保存しない。
      if (this.pending.get(key) === request) this.setCache(key, value);
      return value;
    } finally {
      if (this.pending.get(key) === request) this.pending.delete(key);
    }
  }

  list() {
    return [...this.cache.keys()];
  }

  purge() {
    this.cache.clear();
    this.pending.clear();
  }
}

export const memorize = <Args extends unknown[], Result>(
  ttl: number,
  fn: (...args: Args) => Promise<Result>,
): ((...args: Args) => Promise<Result>) => {
  const cache = new TTLCache<string, Result>(ttl);

  const fetcher = async (...args: Args): Promise<Result> => {
    const key = JSON.stringify(args);
    return cache.get(key, () => fn(...args));
  };

  return fetcher;
};

const masterCache = new Map<string, TTLCache<string, unknown>>();

export const getCaches = () => {
  return [...masterCache].map(([key, cache]) => ({ key, cache: cache.list() }));
};

export const purgeCache = (key: string) => {
  masterCache.get(key)?.purge();
};

export const memorizeWithKey = <Args extends unknown[], Result>(
  ttl: number,
  key: string,
  fn: (...args: Args) => Promise<Result>,
  maxEntries?: number,
): ((...args: Args) => Promise<Result>) => {
  const cache = new TTLCache<string, Result>(ttl, maxEntries);
  masterCache.set(key, cache);

  const fetcher = async (...args: Args): Promise<Result> => {
    const key = JSON.stringify(args);
    return cache.get(key, () => fn(...args));
  };

  return fetcher;
};
