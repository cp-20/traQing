type Entry<V> = { value: V; freshUntil: number };

type Options = {
  // 秒。省くと、版が変わるまで有効。
  ttl?: number;
  maxEntries: number;
};

// 同じ鍵の処理をまとめ、最近使った順に件数で制限するキャッシュ。
// 期限が切れた値はすぐ返し、裏で取り直す。取り直しに失敗しても古い値を返し続ける。
export class Cache<V> {
  #entries = new Map<string, Entry<V>>();
  #pending = new Map<string, Promise<V>>();
  #generation = 0;

  constructor(private readonly options: Options) {}

  get(key: string, load: () => Promise<V>): Promise<V> {
    const entry = this.#entries.get(key);
    if (entry) {
      this.#entries.delete(key);
      this.#entries.set(key, entry);
      if (Date.now() >= entry.freshUntil) {
        // 取り直しに失敗したら、少し待ってから次を試す。
        this.#load(key, load).catch(() => {
          entry.freshUntil = Date.now() + 10_000;
        });
      }
      return Promise.resolve(entry.value);
    }
    return this.#load(key, load);
  }

  peek(key: string): V | undefined {
    return this.#entries.get(key)?.value;
  }

  set(key: string, value: V) {
    this.#entries.delete(key);
    this.#entries.set(key, { value, freshUntil: Date.now() + (this.options.ttl ?? Infinity) * 1000 });
    for (const oldest of this.#entries.keys()) {
      if (this.#entries.size <= this.options.maxEntries) break;
      this.#entries.delete(oldest);
    }
  }

  delete(key: string) {
    this.#entries.delete(key);
    this.#pending.delete(key);
  }

  clear() {
    this.#generation++;
    this.#entries.clear();
    this.#pending.clear();
  }

  get size() {
    return this.#entries.size;
  }

  async #load(key: string, load: () => Promise<V>): Promise<V> {
    const pending = this.#pending.get(key);
    if (pending) return pending;
    const generation = this.#generation;
    const request = load();
    this.#pending.set(key, request);
    try {
      const value = await request;
      // 処理中に消された場合は、消す前のデータから作った値を残さない。
      if (generation === this.#generation && this.#pending.get(key) === request) this.set(key, value);
      return value;
    } finally {
      if (this.#pending.get(key) === request) this.#pending.delete(key);
    }
  }
}
