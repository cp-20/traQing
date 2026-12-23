import type {
  Channel,
  ChannelList,
  FileInfo,
  Message,
  MyUserDetail,
  Ogp,
  StampWithThumbnail,
  User,
  UserDetail,
  UserGroup,
  UserSubscribeState,
} from 'traq-bot-ts';
import { config } from '../config';

export type { Channel, FileInfo, Message, MyUserDetail, StampWithThumbnail, User, UserGroup };

export class TraqError extends Error {
  constructor(
    readonly status: number,
    path: string,
  ) {
    super(`traQの ${path} が ${status} を返しました`);
    this.name = 'TraqError';
  }
}

export const apiBase = () => `${config.traqOrigin}/api/v3`;

const send = async (path: string, token: string, init: RequestInit = {}) => {
  const res = await fetch(`${apiBase()}${path}`, {
    signal: AbortSignal.timeout(15_000),
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...init.headers },
  });
  if (res.ok) return res;
  await res.body?.cancel();
  throw new TraqError(res.status, path);
};

const get = async <T>(path: string, token = config.traqToken): Promise<T> => (await send(path, token)).json();

export type SearchQuery = { after?: string; before?: string; limit?: number; offset?: number };

export const traq = {
  // 閲覧者のトークンで呼ぶもの。
  me: (token: string) => get<MyUserDetail>('/users/me', token),
  mySubscriptions: (token: string) => get<UserSubscribeState[]>('/users/me/subscriptions', token),
  setSubscription: async (token: string, channelId: string, level: number) => {
    await send(`/users/me/subscriptions/${channelId}`, token, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level }),
    });
  },
  // Botはこのエンドポイントを使えない。
  ogp: (token: string, url: string) => get<Ogp>(`/ogp?${new URLSearchParams({ url })}`, token),

  // Botのトークンで呼ぶもの。
  users: () => get<User[]>('/users?include-suspended=true'),
  user: (id: string) => get<UserDetail>(`/users/${id}`),
  groups: () => get<UserGroup[]>('/groups'),
  channels: async (): Promise<Channel[]> => (await get<ChannelList>('/channels')).public,
  channelSubscribers: (id: string) => get<string[]>(`/channels/${id}/subscribers`),
  stamps: () => get<StampWithThumbnail[]>('/stamps'),
  message: (id: string) => get<Message>(`/messages/${id}`),
  fileMeta: (id: string) => get<FileInfo>(`/files/${id}/meta`),
  // ファイルの先頭だけを読む。範囲の指定が無視されても、残りは受け取らない。
  fileHead: async (id: string, bytes: number) => {
    const res = await send(`/files/${id}`, config.traqToken, { headers: { Range: `bytes=0-${bytes - 1}` } });
    const decoder = new TextDecoder();
    let text = '';
    for await (const chunk of res.body ?? []) {
      text += decoder.decode(chunk, { stream: true });
      if (text.length >= bytes) break;
    }
    return text;
  },
  searchMessages: (query: SearchQuery) => {
    const params = new URLSearchParams({ sort: 'createdAt' });
    for (const [key, value] of Object.entries(query)) if (value !== undefined) params.set(key, String(value));
    return get<{ totalHits: number; hits: Message[] }>(`/messages?${params}`);
  },
};
