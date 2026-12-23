import type { Channel, FileInfo, Message, MessageStamp, StampWithThumbnail, User, UserGroup } from 'traq-bot-ts';

// テスト用のtraQの中身。同じ引数からは常に同じ内容ができる。
export type World = {
  users: User[];
  channels: Channel[];
  stamps: StampWithThumbnail[];
  groups: UserGroup[];
  tags: Map<string, string[]>;
  subscribers: Map<string, string[]>;
  // 新しい順。
  messages: Message[];
  files: Map<string, FileInfo>;
  // 表示の確認に使う投稿。名前からIDを引く。
  posts: Record<string, string>;
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const kinds = { user: 1, channel: 2, stamp: 3, group: 4, message: 5, file: 6 } as const;
export const idOf = (kind: keyof typeof kinds, index: number) =>
  `0190${String(kinds[kind]).padStart(4, '0')}-0000-7000-8000-${index.toString(16).padStart(12, '0')}`;

export const createRandom = (seed: number) => {
  // mulberry32
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
};

const names = [
  ['alice', 'アリス'],
  ['Bob', 'ボブ・ザ・ビルダー'],
  ['carol', 'キャロル'],
  ['dave', 'とても長い表示名を設定している利用者のデイブさん'],
  ['eve', 'イブ'],
  ['frank', 'frank'],
  ['grace', 'グレース'],
  ['heidi', 'ハイジ'],
  ['ivan', 'イワン'],
  ['judy', 'ジュディ'],
  ['mallory', '<script>マロリー</script>'],
  ['niaj', 'ニアジ'],
  ['BOT_reporter', '定時報告Bot'],
  ['BOT_ci', 'CI通知'],
] as const;

export const botNames = new Set(['BOT_reporter', 'BOT_ci']);

const channelPaths = [
  'general',
  'random',
  'gps',
  'gps/times',
  'gps/times/alice',
  'gps/times/Bob',
  'gps/times/carol',
  'team',
  'team/SysAd',
  'team/SysAd/とても長い名前のチャンネルで折り返しや省略を確かめる',
  'bot',
  'bot/reports',
  'old',
  'event',
  'event/hackathon_2026_winter',
  'event/hackathon_2026_winter/チーム17の開発と進捗の記録',
  'event/hackathon_2026_winter/チーム17の開発と進捗の記録/random',
];

const stampNames = [
  'iine',
  'kusa',
  'tada',
  'eyes',
  'naruhodo',
  'Otsukare',
  'party_parrot',
  'w',
  'heart',
  'fire',
  'thinking',
  'ok',
  'sushi',
  'a-very-long-stamp-name-for-layout',
];

const time = (value: number) => new Date(value).toISOString();

const buildFiles = (now: number): FileInfo[] => {
  const file = (index: number, name: string, mime: string, thumbnail?: [string, number, number], animated = false) => ({
    id: idOf('file', index),
    name,
    mime,
    size: 123_456 * (index + 1),
    md5: '',
    isAnimatedImage: animated,
    createdAt: time(now - 10 * HOUR),
    thumbnails: thumbnail ? [{ type: thumbnail[0], mime: 'image/png', width: thumbnail[1], height: thumbnail[2] }] : [],
    thumbnail: null,
    channelId: idOf('channel', 0),
    uploaderId: idOf('user', 1),
  });
  return [
    file(0, 'landscape.png', 'image/png', ['image', 360, 202]),
    file(1, 'portrait.png', 'image/png', ['image', 270, 480]),
    file(2, 'animated.gif', 'image/gif', ['image', 200, 200], true),
    file(3, 'movie.mp4', 'video/mp4', ['image', 360, 202]),
    file(4, '収録した音声.wav', 'audio/wav', ['waveform', 600, 60]),
    file(5, '資料.pdf', 'application/pdf'),
    file(6, 'tiny.png', 'image/png', ['image', 24, 24]),
    file(7, '収録した音声の続き.wav', 'audio/wav', ['waveform', 600, 60]),
    ...Array.from({ length: 3 }, (_, index) => file(8 + index, `資料${index + 2}.pdf`, 'application/pdf')),
    file(11, 'figure.svg', 'image/svg+xml'),
  ] as FileInfo[];
};

type Options = {
  now: number;
  // 作る投稿の数と、さかのぼる日数。
  size?: number;
  days?: number;
  origin?: string;
  seed?: number;
};

export const createWorld = ({
  now,
  size = 2000,
  days = 420,
  origin = 'https://q.trap.jp',
  seed = 7,
}: Options): World => {
  const random = createRandom(seed);
  const below = (limit: number) => Math.floor(random() * limit);
  // 小さい番号ほど選ばれやすくし、順位に差をつける。
  const skewed = (limit: number) => Math.floor(random() ** 2 * limit);

  const users = names.map(([name, displayName], index): User => ({
    id: idOf('user', index),
    name,
    displayName,
    iconFileId: idOf('file', 100 + index),
    bot: botNames.has(name),
    state: 1,
    updatedAt: time(now),
  }));
  const channels = channelPaths.map((path, index): Channel => {
    const parent = channelPaths.indexOf(path.split('/').slice(0, -1).join('/'));
    return {
      id: idOf('channel', index),
      parentId: parent === -1 ? null : idOf('channel', parent),
      archived: path === 'old',
      force: false,
      topic: path === 'general' ? '全体へのお知らせ' : '',
      name: path.split('/').at(-1) ?? '',
      children: channelPaths.flatMap((child, at) =>
        child.startsWith(`${path}/`) && !child.slice(path.length + 1).includes('/') ? [idOf('channel', at)] : [],
      ),
    };
  });
  // 終わりの6つは、この30日の間に作られたもの。同じ人が同じ日に2つ作ったものを含む。
  const recent = [
    { creator: 1, days: 25 },
    { creator: 1, days: 25 },
    { creator: 2, days: 12 },
    { creator: 3, days: 5 },
    { creator: 3, days: 5 },
    { creator: 0, days: 2 },
  ];
  const births = stampNames.map(
    (_, index) => recent[index - stampNames.length + recent.length] ?? { creator: index % 5, days: 800 - index },
  );
  const stamps = stampNames.map((name, index): StampWithThumbnail => ({
    id: idOf('stamp', index),
    name,
    creatorId: idOf('user', births[index]?.creator ?? 0),
    createdAt: time(now - (births[index]?.days ?? 0) * DAY - index),
    updatedAt: time(now - (births[index]?.days ?? 0) * DAY - index),
    fileId: idOf('file', 200 + index),
    isUnicode: false,
    hasThumbnail: true,
  }));
  const group = (
    index: number,
    name: string,
    members: number[],
    createdAt = now - 100 * DAY,
    type = '',
  ): UserGroup => ({
    id: idOf('group', index),
    name,
    description: `${name}のグループ`,
    type,
    icon: '',
    members: members.map((member) => ({ id: idOf('user', member), role: '' })),
    createdAt: time(createdAt),
    updatedAt: time(createdAt),
    admins: [idOf('user', members[0] ?? 0)],
  });
  const groups = [
    group(0, 'SysAd', [0, 1, 2, 3]),
    group(1, 'graphics', [4, 5]),
    // 学年のグループ。1人は1つにだけ入り、Botと、どの学年にも入っていない人がいる。
    group(2, '23B', [0, 5, 6, 7, 8], now - 300 * DAY, 'grade'),
    group(43, '24B', [1, 2, 3, 4], now - 200 * DAY, 'grade'),
    // 班と、その全員が入っている参加者のグループ。
    group(44, 'camp_participants', [0, 1, 2, 3, 4, 5, 6, 7], now - 96 * DAY),
    group(45, 'camp_team_red', [1, 2, 3], now - 95 * DAY),
    group(46, 'camp_team_blue', [5, 6], now - 95 * DAY),
    // 行事のたびに作るため、1人がたくさんのグループに入っていることがある。
    ...Array.from({ length: 40 }, (_, index) =>
      group(3 + index, `hackathon_チーム${index + 1}`, [0], now - (90 - index) * DAY),
    ),
  ];

  const files = new Map(buildFiles(now).map((file) => [file.id, file]));

  const stampOf = (user: number, stamp: number, createdAt: number, count = 1): MessageStamp => ({
    userId: idOf('user', user),
    stampId: idOf('stamp', stamp),
    count,
    createdAt: time(Math.min(createdAt, now - 1000)),
    updatedAt: time(Math.min(createdAt, now - 1000)),
  });
  let nextMessage = 0;
  const message = (
    user: number,
    channel: number,
    createdAt: number,
    content: string,
    reactions: MessageStamp[],
    editedAt = createdAt,
  ): Message => ({
    id: idOf('message', nextMessage++),
    userId: idOf('user', user),
    channelId: idOf('channel', channel),
    content,
    createdAt: time(createdAt),
    updatedAt: time(editedAt),
    pinned: false,
    stamps: reactions,
    threadId: null,
  });

  const posts: Record<string, string> = {};
  const showcase: Message[] = [];
  // countが多いほど上位に出る。1人が同じスタンプを2種類までつける。
  const show = (key: string, hoursAgo: number, count: number, content: string, edited = false) => {
    const createdAt = now - hoursAgo * HOUR;
    const reactions = Array.from({ length: count }, (_, index) =>
      stampOf(index % 12, Math.floor(index / 12) + (index % 3), createdAt + index * 1000),
    );
    const post = message(1, 4, createdAt, content, reactions, edited ? createdAt + 600_000 : createdAt);
    posts[key] = post.id;
    showcase.push(post);
  };
  const file = (index: number) => `${origin}/files/${idOf('file', index)}`;
  const link = (key: string) => `${origin}/messages/${posts[key]}`;
  show('plain', 20, 3, '引用の一番奥にある投稿です');
  show('image', 19, 4, `写真です\n${file(0)}`);
  show('nested', 18, 5, `これを引用します\n${link('plain')}`);
  show('quoteImage', 6, 26, `画像つきの投稿と、引用を引用した投稿\n${link('image')}\n${link('nested')}`, true);
  show(
    'rich',
    5,
    25,
    [
      '# 見出し',
      '**強調**と`code`と!!ネタバレ!!と$x^2$',
      '',
      '- 箇条書き',
      '- :tada.large.rotate: !{"type":"user","raw":"@alice","id":"' + idOf('user', 0) + '"}',
      '',
      '> 引用文',
      '',
      '```ts',
      'const answer = "とても長い行は、折り返さずに横へスクロールする。とても長い行は、折り返さずに横へスクロールする。";',
      '```',
      '',
      '| 列 | 値 |',
      '| -- | -- |',
      '| a | 1 |',
    ].join('\n'),
  );
  show(
    'table',
    4.5,
    19,
    [
      Array.from({ length: 9 }, (_, index) => `| メンバー${index + 1} `).join(''),
      '| -- '.repeat(9),
      '| @alice '.repeat(9),
    ].join('\n'),
  );
  show('images', 4, 24, `複数の画像\n${file(1)}\n${file(2)}\n${file(6)}`);
  show('media', 3, 23, `動画と音声とファイル\n${file(3)}\n${file(4)}\n${file(5)}`);
  show('link', 2, 22, 'リンク https://example.com/article');
  show('long', 1.5, 21, Array.from({ length: 60 }, (_, index) => `${index + 1}行目の文章です。  `).join('\n'));
  show('sounds', 3, 15, `音声が2つとファイル\n${file(4)}\n${file(7)}\n${file(5)}`);
  show('documents', 3, 14, `資料を4つ\n${file(5)}\n${file(8)}\n${file(9)}\n${file(10)}`);
  show('single', 1.2, 20, file(1));
  show('vector', 1.1, 13, `図です\n${file(11)}`);
  show('tweet', 1.1, 19, 'https://x.com/trapcctv/status/1234567890');

  const history: Message[] = [];
  // 階層が深いチャンネルと名前の長いスタンプも、一覧の上位に出す。
  for (let index = 0; index < 60; index++) {
    const createdAt = now - (index + 1) * 5 * HOUR;
    const stamp = stampOf(1, stampNames.length - 1, createdAt + index * 1000);
    history.push(message(0, channelPaths.length - 1, createdAt, `進捗 ${index}`, [stamp]));
  }
  const today = Math.floor((now + 9 * HOUR) / DAY) * DAY - 9 * HOUR;
  while (history.length < size) {
    // 深夜の投稿を減らし、時刻による偏りを作る。
    // 投稿した人やチャンネルまで現在の時刻で変わると、時間帯によって落ちるテストができる。変わるのは日付だけにする。
    const hour = random() < 0.1 ? random() * 8 : 8 + random() * 16;
    const time = Math.floor(today - below(days) * DAY + hour * HOUR);
    const createdAt = time > now - HOUR ? time - DAY : time;
    const fromBot = random() < 0.2;
    const user = fromBot ? 12 + below(2) : skewed(12);
    const channel = fromBot ? 11 : skewed(11);
    const seen = new Set<string>();
    const reactions: MessageStamp[] = [];
    for (let index = below(5); index > 0; index--) {
      const reactor = random() < 0.1 ? 12 : skewed(12);
      const stamp = skewed(stampNames.length);
      if (seen.has(`${reactor}-${stamp}`)) continue;
      seen.add(`${reactor}-${stamp}`);
      reactions.push(stampOf(reactor, stamp, createdAt + below(2 * HOUR), 1 + below(3)));
    }
    history.push(message(user, channel, createdAt, `投稿 ${history.length} です`.repeat(1 + below(4)), reactions));
  }

  return {
    users,
    channels,
    stamps,
    groups,
    tags: new Map([
      // 番号だけが違うタグは、いくらでも増える。全角の番号も混ざる。
      [idOf('user', 0), ['アルゴリズム', 'Rust', ...Array.from({ length: 12 }, (_, index) => `チーム${index + 1}`)]],
      [idOf('user', 1), ['Rust', 'チーム３', '2026年']],
      [idOf('user', 2), ['2025年', 'チーム5']],
    ]),
    subscribers: new Map(
      channels.map((channel, index) => [
        channel.id,
        users.filter((_, at) => (at * 7 + index * 3) % 5 < 2).map((user) => user.id),
      ]),
    ),
    messages: [...showcase, ...history].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    files,
    posts,
  };
};
