import type { Bucket } from './period';

export type UserRef = { id: string; name: string; displayName: string; bot: boolean };
// shortは、上の階層の名前を、兄弟と区別できるいちばん短い先頭の部分にして並べたもの。
export type ChannelRef = { id: string; path: string; short: string };
export type StampRef = { id: string; name: string };
export type GroupRef = { id: string; name: string };

export type Me = UserRef;

export type RankingKind = 'poster' | 'channel' | 'giver' | 'receiver' | 'stampChannel' | 'stamp';
export type CurrentKind = 'members' | 'groups' | 'taggedUsers' | 'tags' | 'subscribers';
export type MapKind = RankingKind | 'groups' | 'taggedUsers' | 'subscribers';
// 件数の多い順、前の期間から増えた件数の多い順、新しく作られた順。
export type Sort = 'count' | 'rise' | 'new';

// 領域の幅と高さに対する割合 (%) で表した、左上の位置と大きさ。
export type Box = [x: number, y: number, width: number, height: number];
// 横長の画面と縦長の画面では、詰め方を変える。
export type Placed = { wide: Box; narrow: Box };

// 名前を引けなかった対象 (削除されたチャンネルなど) はrefがnullになる。
export type Target =
  | { type: 'user'; id: string; ref: UserRef | null }
  | { type: 'channel'; id: string; ref: ChannelRef | null }
  | { type: 'stamp'; id: string; ref: StampRef | null }
  | { type: 'group'; id: string; ref: GroupRef | null }
  | { type: 'tag'; id: string; ref: { name: string } };

export type RankingRow = {
  target: Target;
  rank: number;
  count: number;
  previous: number | null;
  line?: number[];
  level?: number;
};

export type Ranking = {
  rows: RankingRow[];
  // 対象の数と、件数の合計。
  size: number;
  total: number;
  // 1位の件数。棒の長さの基準にする。
  max: number;
};

// 地図の1区画。下の階層があればnodesに入れ子で並べ、件数はその合計にする。userとstampは、マスに描く絵。
// restは、1マスにまとめた残りの数。そのときのpathは、まとめた階層を指す。
// shortは、間の階層を省いて描くときに、省いた階層の名前を略すのに使う (ChannelRefと同じ)。
export type MapNode = Compared &
  Placed & { path: string; short?: string; rest?: number; nodes?: MapNode[]; user?: UserRef; stamp?: StampRef };
// pathは、見ている階層。全体のときはnullになる。ユーザーの階層は学年で、グループの名前に@を付けたもの。
export type MapView = Compared & { path: string | null; nodes: MapNode[] };

// 順位に並ぶもの (チャンネルかスタンプ) ごとの、件数の多い人の上位と、全員の数。
export type People = { users: UserRef[]; size: number };
export type PeopleView = Record<string, People>;

export type Compared = { count: number; previous: number | null };
export type Ranked = Compared & { rank: number | null };

export type SeriesView = { counts: number[]; week: number[]; total: number };

export type ActivityView = {
  start: number;
  end: number;
  bucket: Bucket;
  // 途中の刻みの位置。終わった期間ではnull。
  partial: number | null;
  series: { key: 'posts' | 'given' | 'received' | 'stamps'; data: SeriesView; previous: number | null }[];
};

export type OverviewView = ActivityView & {
  posters: Compared;
  channels: Compared;
  chars: Compared;
  // Botを除いたために数えていない投稿の数。
  hiddenBotPosts: number;
};

export type Lifetime = { count: number; rank: number | null };

export type UserView = {
  user: UserRef;
  groups: GroupRef[];
  tags: string[];
};

export type ChannelView = {
  channel: ChannelRef;
  topic: string;
  archived: boolean;
  children: ChannelRef[];
};

export type StampView = { stamp: StampRef; creator: UserRef | null };

export type LifetimeView = Partial<Record<'posts' | 'stamps' | 'given' | 'received' | 'subscribers', Lifetime>>;
export type GroupView = { group: GroupRef; description: string; members: UserRef[]; admins: string[] };
// 人の集まりの一覧。membersは、よく投稿している人から数人だけ。
// similarは、番号だけが違うために1つにまとめた、ほかのタグの数。
export type Gathering = { name: string; count: number; members: UserRef[]; similar?: number };
export type GatheringsView = { rows: Gathering[]; size: number };

export type SearchHit = Target & { ref: NonNullable<Target['ref']> };

export type FileView = {
  id: string;
  name: string;
  size: number;
  type: 'image' | 'audio' | 'video' | 'pdf' | 'slide' | 'file';
  animated: boolean;
  createdAt: number;
  thumbnail: { width: number; height: number } | null;
  // SVGの寸法。traQはサムネイルを作らない。
  vector: { width: number; height: number } | null;
  waveform: { width: number; height: number } | null;
  uploader: UserRef | null;
  uploaderIcon: string | null;
  channel: ChannelRef | null;
};

export type LinkView = {
  url: string;
  type: string;
  title: string;
  description?: string;
  image?: string;
  video?: string;
};

// pendingは、時間内に情報を取得できなかったリンク。
type EmbedBase = { url: string; og: LinkView | null; pending: boolean };
export type EmbedView = ({ type: 'link' } & EmbedBase) | ({ type: 'post'; id: string; user?: string } & EmbedBase);

export type QuoteView = { id: string; state: 'loaded'; message: MessageView } | { id: string; state: 'missing' };

export type MessageView = {
  id: string;
  author: UserRef | null;
  channel: ChannelRef | null;
  createdAt: number;
  editedAt: number | null;
  html: string;
  hasMath: boolean;
  quotes: QuoteView[];
  files: FileView[];
  embeds: EmbedView[];
  stamps: { stamp: StampRef | null; id: string; count: number }[];
};

export type PostRow = { rank: number; count: number; message: MessageView };
export type PostsView = { rows: PostRow[]; size: number };

export type DataInfo = { version: string; syncedAt: number };

export type SubscriptionsView = Ranking & {
  // 購読しているチャンネルへの投稿数と、全体の投稿数。
  subscribed: number;
  posts: number;
};

export type Metric = {
  path: string;
  query: string;
  count: number;
  totalMs: number;
  averageMs: number;
  p99Ms: number;
  histogram: number[];
};
export type MetricsView = { rows: Metric[]; buckets: string[] };

export type RawView = {
  // まとめ方に応じて、対象・投稿のID・日時の文字列のどれかが入る。まとめないときはどれもない。
  rows: { target?: Target; message?: string; time?: string; count: number }[];
  // 条件に指定した対象。IDだけが入ったURLを開いたときに、名前を表示するために使う。
  selected: Partial<Record<'userId' | 'messageUserId' | 'channelId' | 'stampId', Target>>;
};
