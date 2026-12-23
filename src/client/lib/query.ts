import { useContext, useEffect, useReducer, useRef } from 'preact/hooks';
import { type Params, type QueryName, queryKey, type Result } from '@/shared/queries';
import { AppContext } from './app-context';

export class QueryError extends Error {
  constructor(readonly status: number) {
    super(`問い合わせが ${status} で失敗しました`);
  }
}

type Entry = { data?: unknown; error?: number; at: number; loading: boolean };

const maxEntries = 300;
const freshFor = 60_000;

// 問い合わせの結果を画面をまたいで覚える。古い結果はすぐ表示し、裏で取り直す。
export class QueryStore {
  #entries = new Map<string, Entry>();
  #listeners = new Map<string, Set<() => void>>();

  constructor(private readonly load: (key: string) => Promise<unknown>) {}

  read(key: string): Entry | undefined {
    return this.#entries.get(key);
  }

  seed(key: string, data: unknown) {
    this.#update(key, { data, at: Date.now(), loading: false });
  }

  fail(key: string, status: number) {
    this.#update(key, { ...this.#entries.get(key), error: status, at: Date.now(), loading: false });
  }

  // 結果が別の経路 (HTMLの続き) で届く予定の鍵。届くまで問い合わせない。
  expect(key: string) {
    this.#update(key, { at: 0, loading: true });
  }

  // なければ取りに行く。失敗したものは、利用者がやり直すまで問い合わせない。
  ensure(key: string) {
    const entry = this.#entries.get(key);
    if (entry && (entry.loading || entry.error !== undefined || Date.now() - entry.at < freshFor)) return;
    void this.fetch(key);
  }

  async fetch(key: string) {
    this.#update(key, { data: this.#entries.get(key)?.data, at: 0, loading: true });
    try {
      this.seed(key, await this.load(key));
    } catch (error) {
      this.fail(key, error instanceof QueryError ? error.status : 0);
    }
  }

  subscribe(key: string, listener: () => void) {
    const listeners = this.#listeners.get(key) ?? new Set();
    this.#listeners.set(key, listeners.add(listener));
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.#listeners.delete(key);
    };
  }

  // 利用者の操作で結果が変わったとき。表示中のものは書き換え、ほかは次に開いたときに取り直す。
  revise<N extends QueryName>(name: N, change: (data: Result<N>) => Result<N>) {
    for (const [key, entry] of [...this.#entries]) {
      if (key !== name && !key.startsWith(`${name}?`)) continue;
      if (!this.#listeners.has(key)) this.#entries.delete(key);
      else if (entry.data !== undefined) this.#update(key, { ...entry, data: change(entry.data as Result<N>) });
    }
  }

  // 表示中のものだけを取り直す。
  refreshVisible() {
    for (const key of this.#listeners.keys()) this.ensure(key);
  }

  #update(key: string, entry: Entry) {
    this.#entries.delete(key);
    this.#entries.set(key, entry);
    if (this.#entries.size > maxEntries) {
      const unused = [...this.#entries.keys()].find((candidate) => !this.#listeners.has(candidate));
      if (unused) this.#entries.delete(unused);
    }
    for (const listener of this.#listeners.get(key) ?? []) listener();
  }
}

export type Store = Pick<QueryStore, 'read' | 'ensure' | 'fetch' | 'subscribe' | 'revise'>;

export type Query<T> = {
  data: T | undefined;
  // 条件を変えた直後で、前の条件の結果を表示している。
  stale: boolean;
  error: number | undefined;
  retry: () => void;
};

export const useQuery = <N extends QueryName>(name: N, params: Params<N> | null): Query<Result<N>> => {
  const { store } = useContext(AppContext);
  const [, rerender] = useReducer((count: number) => count + 1, 0);
  const last = useRef<Result<N> | undefined>(undefined);
  const key = params && queryKey(name, params);
  // 描画しながら取得を始める。効果を待つと、その分だけ通信の開始が遅れる。
  if (key) store.ensure(key);
  const entry = key ? store.read(key) : undefined;
  const data = entry?.data as Result<N> | undefined;

  useEffect(() => {
    if (!key) return;
    // 描画してから購読するまでの間に届いた結果を取りこぼさない。
    if (store.read(key) !== entry) rerender(undefined);
    return store.subscribe(key, () => rerender(undefined));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- entryは描画した時点のものと比べるだけ
  }, [store, key]);

  if (data !== undefined) last.current = data;
  return {
    data: data ?? (entry?.error === undefined ? last.current : undefined),
    stale: data === undefined && last.current !== undefined,
    error: data === undefined ? entry?.error : undefined,
    retry: () => key && void store.fetch(key),
  };
};
