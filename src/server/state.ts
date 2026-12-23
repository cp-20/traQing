import { Cache } from './cache';
import { sql } from './db/client';
import { type DataState, readState, stateChannel } from './db/rollup';

let current: DataState = { version: 'empty', since: Date.now(), syncedAt: Date.now() };
const listeners = new Set<() => void>();

// 集計結果のキャッシュ。データの版が変わるまで有効で、変わったらすべて捨てる。
export const statistics = new Cache<unknown>({ maxEntries: 2000 });

export const dataState = () => current;

export const cached = <T>(key: string, load: () => Promise<T>): Promise<T> => statistics.get(key, load) as Promise<T>;

export const onDataChange = (listener: () => void) => {
  listeners.add(listener);
};

/** 集計の版を読み直す。集計がまだ作られていなければfalseを返す。 */
export const refreshState = async (): Promise<boolean> => {
  const next = await readState();
  if (!next) return false;
  if (next.version !== current.version) {
    current = next;
    statistics.clear();
    for (const listener of listeners) listener();
  }
  return true;
};

// 同期が別のプロセスで行われても気付けるよう、通知を受け取る。
export const watchState = () => {
  const refresh = () => {
    refreshState().catch((error) => console.error('[state] 集計の版を確認できませんでした', error));
  };
  // つなぎ直したときは、切れていた間の通知を受け取れていないので、読み直す。
  return sql.listen(stateChannel, refresh, refresh);
};
