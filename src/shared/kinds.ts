import type { CurrentKind, MapKind, RankingKind, Target } from './types';

// 数えるものごとの、並ぶ対象の種類。
export const targetTypes = {
  poster: 'user',
  giver: 'user',
  receiver: 'user',
  channel: 'channel',
  stampChannel: 'channel',
  stamp: 'stamp',
  members: 'group',
  groups: 'user',
  taggedUsers: 'user',
  tags: 'tag',
  subscribers: 'channel',
} as const satisfies Record<RankingKind | CurrentKind, Target['type']>;

const rankingKinds = new Set<string>([
  'poster',
  'giver',
  'receiver',
  'channel',
  'stampChannel',
  'stamp',
] satisfies RankingKind[]);

// 期間を決めて数えるもの。残りは、いまの件数しか分からない。
export const isRankingKind = (kind: RankingKind | CurrentKind): kind is RankingKind => rankingKinds.has(kind);

export type MapType = (typeof targetTypes)[MapKind];

// 番号だけが違うタグを、同じ種類とみなすための形。全角と半角の違いも無視する。
export const tagPattern = (name: string) => name.normalize('NFKC').replace(/\d+/g, '0');
