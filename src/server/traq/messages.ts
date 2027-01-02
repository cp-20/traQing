import { traQMarkdownIt } from '@traptitech/traq-markdown-it';
import { imageUrl, imageWidth } from '@/shared/images';
import type { EmbedView, MessageView } from '@/shared/types';
import { Cache } from '../cache';
import { config } from '../config';
import { type Message, TraqError, traq } from './client';
import { channelRef, type Directory, getDirectory } from './directory';
import { getFileInfo, toFileView } from './files';
import { getLink, parseXPost } from './links';

const cache = new Cache<Message | null>({ ttl: 600, maxEntries: 5000 });

// 削除された投稿と、Botから見えない投稿はnullにする。
export const getMessage = (id: string) =>
  cache.get(id, async () => {
    try {
      return await traq.message(id);
    } catch (error) {
      if (error instanceof TraqError && (error.status === 403 || error.status === 404)) return null;
      throw error;
    }
  });

// markdown-itのプラグインは、作成時に渡された参照を持ち続ける。名簿だけを差し替えて使い回す。
let directory: Directory;

const stampIdByFile = new WeakMap<Directory, Map<string, string>>();
const stampId = (fileId: string) => {
  let ids = stampIdByFile.get(directory);
  if (!ids) {
    ids = new Map([...directory.stamps.values()].map((stamp) => [stamp.fileId, stamp.id]));
    stampIdByFile.set(directory, ids);
  }
  return ids.get(fileId);
};

// 背景画像は画面の精細さで選び分けられないので、3倍のスマートフォンでも粗く見えない大きさにする。
const stampWidth = (size: number) => imageWidth(size * 2.5);
// .large. などを付けたスタンプの大きさ。何も付けなければ24px。
const stampSizes = { small: 16, large: 32, 'ex-large': 48 };
const sizedStamp = /(<i class="emoji message-emoji (small|large|ex-large)"[^>]+?width=)\d+&amp;height=\d+/g;

const parser = new traQMarkdownIt(
  {
    getUser: (id) => directory.users.get(id),
    getChannel: (id) => directory.channels.get(id),
    getUserGroup: (id) => directory.groups.get(id),
    // 描画結果は全員で共有する。自分宛てのメンションは、閲覧者ごとのCSSで目立たせる。
    getMe: () => undefined,
    getStampByName: (name) => {
      const stamp = directory.stampByName(name);
      return stamp?.name === name ? stamp : undefined;
    },
    getUserByName: (name) => {
      const user = directory.userByName(name);
      return user?.name === name ? { iconFileId: `icon:${user.name}` } : undefined;
    },
    generateUserHref: () => '',
    generateUserGroupHref: () => '',
    generateChannelHref: () => '',
    generateStampHref: (fileId) => {
      const user = fileId.startsWith('icon:') ? fileId.slice(5) : undefined;
      const id = user ? undefined : stampId(fileId);
      if (user) return imageUrl(config.imageOrigin, 'icon', user, stampWidth(24));
      return id ? imageUrl(config.imageOrigin, 'stamp', id, stampWidth(24)) : `/api/files/${fileId}`;
    },
  },
  undefined,
  config.traqOrigin,
);

// カード全体が投稿へのリンクなので、メンションとチャンネル名はリンクにせず、色の付いた文字にする。
const { renderer, utils } = parser.md;
type Mention = { meta: { type: 'user' | 'group' | 'channel'; data: string } };
renderer.rules.traq_extends_link_open = (tokens: Mention[], index: number) => {
  const { type, data } = (tokens[index] as Mention).meta;
  // 自分宛てかどうかを見分ける印。idは投稿に書かれたままなので、必ずエスケープする。
  const target = type === 'channel' ? '' : ` data-mention="${utils.escapeHtml(data)}"`;
  return `<span class="message-${type}-link"${target}>`;
};
renderer.rules.traq_extends_link_close = () => '</span>';

// 画像や引用のURLだけの投稿は、それらを除くと空の段落だけが残る。
export const isBlank = (html: string) =>
  !/<(img|hr)|class="(emoji|katex)/.test(html) && !html.replace(/<[^>]+>/g, '').trim();

export const renderMarkdown = (content: string, names: Directory) => {
  directory = names;
  const rendered = parser.render(content);
  return {
    ...rendered,
    renderedText: rendered.renderedText.replace(sizedStamp, (_, before: string, size: keyof typeof stampSizes) => {
      const width = stampWidth(stampSizes[size]);
      return `${before}${width}&amp;height=${width}`;
    }),
  };
};

const collectStamps = (message: Message, names: Directory): MessageView['stamps'] => {
  const totals = new Map<string, { count: number; first: string }>();
  for (const { stampId: id, count, createdAt } of message.stamps) {
    const current = totals.get(id);
    totals.set(id, {
      count: (current?.count ?? 0) + count,
      first: current && current.first < createdAt ? current.first : createdAt,
    });
  }
  return [...totals]
    .sort(([a, x], [b, y]) => x.first.localeCompare(y.first) || a.localeCompare(b))
    .map(([id, { count }]) => {
      const stamp = names.stamps.get(id);
      return { id, count, stamp: stamp ? { id, name: stamp.name } : null };
    });
};

const within = <T>(request: Promise<T>, ms: number): Promise<T | undefined> =>
  Promise.race([request, new Promise<undefined>((resolve) => setTimeout(resolve, ms, undefined))]);

const linkWait = 800;

const toEmbed = async (url: string, token: string): Promise<EmbedView> => {
  const og = await within(
    getLink(url, token).catch(() => null),
    linkWait,
  );
  const post = parseXPost(url);
  const base = { url, og: og ?? null, pending: og === undefined };
  return post && !og?.image ? { type: 'post', ...base, ...post } : { type: 'link', ...base };
};

// 引用の引用までは中身を見せる。それより深いものは、投稿の主題から離れるので出さない。
const depthLimit = 2;

// 投稿の表示に必要なものを、引用先や添付ファイルの寸法まで揃えて返す。画面側は届いたものを並べるだけで、後から高さが変わらない。
const buildView = async (message: Message, token: string, depth: number): Promise<MessageView> => {
  const names = await getDirectory();
  const { embeddings, renderedText } = renderMarkdown(message.content, names);
  const ids = (type: 'file' | 'message') => embeddings.flatMap((item) => (item.type === type ? [item.id] : []));
  const urls = depth === 0 ? embeddings.flatMap((item) => (item.type === 'url' ? [item.url] : [])) : [];
  const [quotes, files, embeds] = await Promise.all([
    Promise.all(
      (depth < depthLimit ? ids('message') : []).map(async (id): Promise<MessageView['quotes'][number]> => {
        const quoted = await getMessageView(id, token, depth + 1).catch(() => null);
        return quoted ? { id, state: 'loaded', message: quoted } : { id, state: 'missing' };
      }),
    ),
    Promise.all(ids('file').map((id) => getFileInfo(id).catch(() => null))),
    Promise.all([...new Set(urls)].map((url) => toEmbed(url, token))),
  ]);
  const createdAt = Date.parse(message.createdAt);
  const updatedAt = Date.parse(message.updatedAt);
  return {
    id: message.id,
    author: names.users.get(message.userId) ?? null,
    channel: channelRef(names.channels.get(message.channelId)),
    createdAt,
    editedAt: updatedAt > createdAt ? updatedAt : null,
    html: isBlank(renderedText) ? '' : renderedText,
    hasMath: renderedText.includes('class="katex'),
    quotes,
    files: files.flatMap((file) => (file ? [toFileView(file, names)] : [])),
    embeds,
    stamps: collectStamps(message, names),
  };
};

export const getMessageView = async (id: string, token: string, depth = 0): Promise<MessageView | null> => {
  const message = await getMessage(id);
  return message ? buildView(message, token, depth) : null;
};
