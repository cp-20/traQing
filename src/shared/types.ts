import type { Bucket } from './period';

export type UserRef = { id: string; name: string; displayName: string; bot: boolean };
// shortは、上の階層の名前を、兄弟と区別できるいちばん短い先頭の部分にして並べたもの。
export type ChannelRef = { id: string; path: string; short: string };
export type StampRef = { id: string; name: string };
export type GroupRef = { id: string; name: string };

export type Me = UserRef;

export type RankingKind = 'poster' | 'channel' | 'giver' | 'receiver' | 'stampChannel' | 'stamp';
export type CurrentKind = 'members' | 'groups' | 'taggedUsers' | 'tags' | 'subscribers';
export type MapKind = 'channel' | 'stampChannel' | 'subscribers';
export type CrowdKind = 'poster' | 'giver' | 'receiver' | 'groups' | 'taggedUsers';
// 件数の多い順、前の期間から増えた件数の多い順、新しく作られた順。
export type Sort = 'count' | 'rise' | 'new';

// 領域の幅と高さに対する割合 (%) で表した、左上の位置と大きさ。
export type Box = [x: number, y: number, width: number, height: number];
// 横長の画面と縦長の画面では、詰め方を変える。
export type Placed<T> = { wide: T; narrow: T };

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
  // 増えた件数の順に並べたとき。
  rising: boolean;
  // 1位の件数か、増えた件数。棒の長さの基準にする。
  max: number;
};

// 地図の1区画。下の階層があればnodesに入れ子で並べ、件数はその合計にする。
// restは、1マスにまとめた残りの数。そのときのpathは、まとめた階層を指す。
// shortは、間の階層を省いて描くときに、省いた階層の名前を略すのに使う (ChannelRefと同じ)。
export type MapNode = Compared & Placed<Box> & { path: string; short?: string; rest?: number; nodes?: MapNode[] };
// pathは、見ている階層。全体のときはnullになる。
export type MapView = Compared & { path: string | null; nodes: MapNode[] };

// 丸の中心の位置 (図の幅と高さに対する%) と、直径と、添える名前の幅 (図の幅に対する%)。
export type Spot = [x: number, y: number, size: number, caption: number];

// 学年ごとの列に、件数の高さで浮かべた顔。othersは、その次に多い人。restは、どちらにも入らない人数。
export type CrowdSection = Compared &
  Placed<[left: number, width: number]> & {
    // 学年のグループの名前に@を付けたもの。人の少ない学年をまとめたときはnullになる。
    name: string | null;
    people: (Compared & Placed<Spot> & { user: UserRef })[];
    others: UserRef[];
    rest: number;
  };
export type CrowdView = Compared & {
  // 見ている学年。全体のときはnullになる。
  path: string | null;
  // 狭い画面での図の幅 (px)。画面のほうが広いときは、顔の大きさを変えずに横の間を空ける。
  width: number;
  sections: CrowdSection[];
  // 高さの目盛り (上からの%)。
  ticks: (Placed<number> & { value: number })[];
};

// 四角の左上の位置 (図の幅と高さに対する%) と、1辺の長さ (図の幅に対する%)。
export type Block = [x: number, y: number, size: number];

// 刻みごとの、ふだんより多く使われたスタンプ。timesは、期間全体の割合から見込まれる数の何倍か。
export type TrendColumn = {
  start: number;
  end: number;
  stamps: (Placed<Block> & { stamp: StampRef; count: number; times: number })[];
};
// widthは、狭い画面での図の幅 (px)。
export type TrendView = Compared & { bucket: Bucket; width: number; columns: TrendColumn[] };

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

// グループを表す円卓。長さは、広い画面でのpx。
export type Desk = {
  name: string;
  count: number;
  // 席に座っている人。よく投稿している人から並べる。
  members: UserRef[];
  // 真ん中に書く名前の行と、その文字の大きさ。
  label: string[];
  font: number;
  // 席の中心までの半径と、全体の半径。
  ring: number;
  radius: number;
  // 席に座りきらない人を表す点の輪。
  crowd: [radius: number, dots: number][];
  // 会場 (全員が別のグループにも入っているグループと、そのグループ) の中にあるか。
  hall: boolean;
  // 図の幅ごとの、中心の位置。図の中央の上からの距離。
  places: [x: number, y: number][];
};
export type DesksView = { desks: Desk[]; size: number; heights: number[] };

// 期間の間に作られたスタンプ。countはその数。作った人が、その日のスタンプを風船のように持つ。
export type BirthsView = Compared & {
  // 狭い画面での、横に送って見る図の幅。
  width: number;
  holders: { user: UserRef; since: number; rest: number; wide: number; narrow: number }[];
  // holderは、持っている人の番号。
  stamps: { stamp: StampRef; count: number; holder: number; wide: Block; narrow: Block }[];
  ticks: { value: number; wide: number; narrow: number }[];
};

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
// stampは、件数をそのスタンプだけで数えたとき。
export type PostsView = { rows: PostRow[]; size: number; stamp: StampRef | null };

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
