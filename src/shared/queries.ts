import type { Filter } from './filter';
import type { RecapComparison, RecapView } from './recap';
import type {
  BirthsView,
  ActivityView,
  ChannelView,
  CrowdKind,
  CrowdView,
  LifetimeView,
  CurrentKind,
  DesksView,
  GatheringsView,
  GroupView,
  LinkView,
  MapKind,
  MapView,
  Me,
  MessageView,
  PeopleView,
  PostsView,
  Ranking,
  RankingKind,
  RawView,
  SearchHit,
  Sort,
  StampView,
  SubscriptionsView,
  TrendView,
  UserRef,
  UserView,
  OverviewView,
  MetricsView,
} from './types';

type Period = { period: string; bots: boolean };
type Page = { limit?: number; offset?: number };
// 地図で選んだ階層だけに絞る。チャンネルはその下のすべて、ユーザーは学年。
type Under = { under?: string };
// 対象はURLに出る名前で指定する。画面は名前の解決を待たずに、必要な問い合わせを同時に始められる。
export type ScopeParams = {
  user?: string;
  channel?: string;
  stamp?: string;
  giver?: string;
  receiver?: string;
  group?: string;
};

// 使っている人の顔を添えられるもの。
export type PeopleKind = 'channel' | 'stampChannel' | 'stamp';

export type RawKind = 'messages' | 'stamps';
// /api/messagesと/api/stampsが受け取る条件。外部のスクリプトも使うため、1.xから変えていない。
export type RawParams = {
  kind: RawKind;
  userId?: string;
  messageUserId?: string;
  channelId?: string;
  stampId?: string;
  // ISO 8601形式の日時。
  after?: string;
  before?: string;
  isBot?: boolean;
  groupBy?: string;
  orderBy?: string;
  order?: string;
  target?: string;
  limit?: number;
  offset?: number;
};

// 画面が使う問い合わせの一覧。/api/q/<名前>?<引数> で呼び出す。
export type Queries = {
  me: { params: Record<never, never>; result: Me };
  overview: { params: Period; result: OverviewView };
  activity: { params: Period & Pick<ScopeParams, 'user' | 'channel' | 'stamp'>; result: ActivityView };
  ranking: {
    params: Period & ScopeParams & Under & Page & { kind: RankingKind; line?: boolean; sort?: Sort };
    result: Ranking;
  };
  // 引数はrankingと揃える。同じ順位に並ぶものの分だけを返す。
  people: {
    params: Period & Pick<ScopeParams, 'stamp'> & Under & Page & { kind: PeopleKind; sort?: Sort };
    result: PeopleView;
  };
  current: { params: Under & Page & { kind: CurrentKind }; result: Ranking };
  map: { params: Period & Under & { kind: MapKind }; result: MapView };
  crowd: { params: Period & Under & { kind: CrowdKind }; result: CrowdView };
  trend: { params: Period; result: TrendView };
  births: { params: Period; result: BirthsView };
  posts: { params: Period & Omit<ScopeParams, 'group' | 'user'> & Page; result: PostsView };
  user: { params: { name: string }; result: UserView };
  channel: { params: { name: string }; result: ChannelView };
  stamp: { params: { name: string }; result: StampView };
  lifetime: { params: Pick<ScopeParams, 'user' | 'channel' | 'stamp'>; result: LifetimeView };
  group: { params: { name: string }; result: GroupView };
  groups: { params: Page & { sort: 'mine' | 'new' | 'size' }; result: DesksView };
  // likeは、番号だけが違うタグ (tagPatternが同じもの) だけに絞る。
  tags: { params: Page & { sort: 'size' | 'mine'; like?: string }; result: GatheringsView };
  tagged: { params: { name: string }; result: UserRef[] };
  message: { params: { id: string }; result: MessageView | null };
  link: { params: { url: string }; result: LinkView | null };
  search: {
    params: { q: string; type?: 'user' | 'channel' | 'stamp' | 'group' | 'tag'; limit?: number };
    result: SearchHit[];
  };
  subscriptions: { params: Period & Page & { level?: number }; result: SubscriptionsView };
  recap: { params: { user: string; year: number }; result: RecapView };
  recapComparison: { params: { user: string; year: number }; result: RecapComparison };
  recapPosts: { params: { user: string; year: number; stamp?: string }; result: PostsView };
  raw: { params: RawParams; result: RawView };
  metrics: { params: { period: string; sort: string; order: string; limit: number }; result: MetricsView };
};

export type QueryName = keyof Queries;
export type Params<N extends QueryName> = Queries[N]['params'];
export type Result<N extends QueryName> = Queries[N]['result'];

// 同じ内容の問い合わせが必ず同じ文字列になるよう、引数を並べ替える。
export const queryKey = <N extends QueryName>(name: N, params: Params<N>): string => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (value === undefined || value === '') continue;
    search.set(key, typeof value === 'boolean' ? (value ? '1' : '0') : String(value));
  }
  const query = search.toString();
  return query ? `${name}?${query}` : name;
};

export const queryUrl = (key: string) => `/api/q/${key}`;

export const filterParams = ({ period, bots }: Filter): Period => ({ period, bots });
