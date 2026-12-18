import type { Channel, Stamp, User, UserGroup } from 'traq-bot-ts';
import { weakMemoize } from '../utils/weakMemoize';

type Named = { name: string; displayName?: string; parentId?: string | null };

// 同じ一覧では小文字化と直近1件の検索結果を共有する。過去のキーワードを保持し続けない。
const createSearch = weakMemoize(<T extends Named>(items: T[]) => {
  const names = items.map((item) => item.name.toLowerCase());
  let lastKeyword: string | undefined;
  let matches: T[] = [];
  return (keyword: string) => {
    if (keyword === lastKeyword) return matches;
    const lower = keyword.toLowerCase();
    const hits: { item: T; position: number }[] = [];
    for (const [i, item] of items.entries()) {
      const position = names[i].indexOf(lower);
      if (position >= 0 || item.displayName?.includes(keyword)) {
        hits.push({ item, position: position < 0 ? Number.POSITIVE_INFINITY : position });
      }
    }
    hits.sort(
      (a, b) =>
        Number(!!a.item.parentId) - Number(!!b.item.parentId) ||
        a.position - b.position ||
        a.item.name.length - b.item.name.length ||
        (a.item.name < b.item.name ? -1 : a.item.name > b.item.name ? 1 : 0),
    );
    lastKeyword = keyword;
    matches = hits.map(({ item }) => item);
    return matches;
  };
});

export const searchUsers = (users: User[], keyword: string) => createSearch(users)(keyword);
export const searchStamps = (stamps: Stamp[], keyword: string) => createSearch(stamps)(keyword);
export const searchGroups = (groups: UserGroup[], keyword: string) => createSearch(groups)(keyword);

const channelsById = weakMemoize((channels: Channel[]) => new Map(channels.map((c) => [c.id, c])));

export const searchChannels = (channels: Channel[], keyword: string) => {
  const [root, ...paths] = keyword.split('/');
  let matches = createSearch(channels)(root);
  for (const path of paths) {
    const byId = channelsById(channels);
    const children = matches
      .flatMap((channel) => channel.children)
      .map((id) => byId.get(id))
      .filter((c) => c !== undefined);
    matches = createSearch(children)(path);
  }
  return matches;
};
