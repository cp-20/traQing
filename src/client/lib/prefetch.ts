import type { Store } from './query';

// 使った鍵を覚えておき、すべて揃うまで待てるようにする。
export const recordKeys = (store: Store) => {
  const keys = new Set<string>();
  const recorder: Store = {
    read: (key) => store.read(key),
    fetch: (key) => store.fetch(key),
    subscribe: (key, listener) => store.subscribe(key, listener),
    revise: (name, change) => store.revise(name, change),
    ensure: (key) => {
      keys.add(key);
      store.ensure(key);
    },
  };
  const isMissing = (key: string) => {
    const entry = store.read(key);
    return entry !== undefined && entry.data === undefined && entry.loading;
  };
  const settled = () =>
    Promise.all(
      [...keys].filter(isMissing).map(
        (key) =>
          new Promise<void>((resolve) => {
            const stop = store.subscribe(key, () => {
              if (isMissing(key)) return;
              stop();
              resolve();
            });
          }),
      ),
    );
  return { recorder, settled };
};
