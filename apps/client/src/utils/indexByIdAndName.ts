import { weakMemoize } from './weakMemoize';

// 同じSWRの配列を使うランキング行や投稿間でインデックスを共有する。
export const indexByIdAndName = weakMemoize(<T extends { id: string; name: string }>(items: T[]) => {
  const byId = new Map<string, T>();
  const byName = new Map<string, T>();
  const byLowerName = new Map<string, T>();
  for (const item of items) {
    byId.set(item.id, item);
    byName.set(item.name, item);
    const lowerName = item.name.toLowerCase();
    if (!byLowerName.has(lowerName)) byLowerName.set(lowerName, item);
  }
  return { byId, byName, byLowerName };
});

// URLの名前は大文字小文字を区別しない。大文字小文字だけが違う名前が並存する場合は完全一致を優先する。
export const findByUrlName = <T extends { id: string; name: string }>(items: T[], name: string): T | undefined => {
  const { byName, byLowerName } = indexByIdAndName(items);
  return byName.get(name) ?? byLowerName.get(name.toLowerCase());
};
