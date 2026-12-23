import type { ActivityView } from '@/shared/types';
import type { IconName } from '../ui/icon';

export type SeriesName = { label: string; short?: string; icon: IconName };

export type SeriesKey = ActivityView['series'][number]['key'];

// 数えるものの呼び方。推移の図の部品とは分けて置く。図を使わない画面が、名前だけのために図のスクリプトまで読み込まないようにする。
export const seriesNames: Record<SeriesKey, SeriesName> = {
  posts: { label: '投稿', icon: 'message' },
  stamps: { label: 'スタンプ', icon: 'smile' },
  given: { label: 'つけたスタンプ', short: 'つけた', icon: 'given' },
  received: { label: 'もらったスタンプ', short: 'もらった', icon: 'received' },
};
