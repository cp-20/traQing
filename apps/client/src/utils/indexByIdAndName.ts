import { weakMemoize } from './weakMemoize';

// 同じSWRの配列を使うランキング行や投稿間でインデックスを共有する。
export const indexByIdAndName = weakMemoize(<T extends { id: string; name: string }>(items: T[]) => {
  const byId = new Map<string, T>();
  const byName = new Map<string, T>();
  for (const item of items) {
    byId.set(item.id, item);
    byName.set(item.name, item);
  }
  return { byId, byName };
});
