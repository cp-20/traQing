import type { ChannelRef, GroupRef, StampRef, UserRef } from '@/shared/types';
import { Cache } from '../cache';
import { type Channel, traq, type User, type UserGroup } from './client';

// URLの名前は大文字と小文字を区別しない。違いがそれだけの名前が並ぶときは、完全に一致するほうを選ぶ。
const byName = <T>(items: Iterable<readonly [string, T]>) => {
  const exact = new Map<string, T>();
  const lower = new Map<string, T>();
  for (const [name, item] of items) {
    exact.set(name, item);
    const key = name.toLowerCase();
    if (!lower.has(key)) lower.set(key, item);
  }
  return (name: string): T | undefined => exact.get(name) ?? lower.get(name.toLowerCase());
};

export type StampEntry = StampRef & { fileId: string; creatorId: string; createdAt: string };

export type Directory = {
  users: Map<string, UserRef>;
  // ユーザーのIDから、アイコンのファイルのID。
  icons: Map<string, string>;
  channels: Map<string, ChannelRef & Pick<Channel, 'topic' | 'archived' | 'children'>>;
  stamps: Map<string, StampEntry>;
  groups: Map<string, UserGroup>;
  userByName: (name: string) => UserRef | undefined;
  channelByPath: (path: string) => ChannelRef | undefined;
  stampByName: (name: string) => StampEntry | undefined;
  groupByName: (name: string) => UserGroup | undefined;
  // ユーザーのIDから、一覧で分ける区画の名前。
  sections: Map<string, string>;
  sectionByName: (name: string) => string | undefined;
};

export const userRef = ({
  id,
  name,
  displayName,
  bot,
}: Pick<User, 'id' | 'name' | 'displayName' | 'bot'>): UserRef => ({
  id,
  name,
  displayName,
  bot,
});
export const groupRef = ({ id, name }: UserGroup): GroupRef => ({ id, name });

export const channelRef = (channel: ChannelRef | undefined): ChannelRef | null =>
  channel ? { id: channel.id, path: channel.path, short: channel.short } : null;

// 使われているほかの兄弟が、同じ文字で始まらなくなるところまで。
const shortNames = (channels: Channel[]) => {
  const names = new Map<string, string>();
  for (const siblings of Map.groupBy(channels, ({ parentId }) => parentId).values()) {
    const heads = new Map<string, number>();
    for (const { name, archived } of siblings) {
      if (archived) continue;
      for (let at = 1; at <= name.length; at++) {
        const head = name.slice(0, at).toLowerCase();
        heads.set(head, (heads.get(head) ?? 0) + 1);
      }
    }
    for (const { id, name, archived } of siblings) {
      let at = 1;
      while (at < name.length && (heads.get(name.slice(0, at).toLowerCase()) ?? 0) > (archived ? 0 : 1)) at++;
      names.set(id, name.slice(0, at));
    }
  }
  return names;
};

const channelPaths = (channels: Channel[]) => {
  const byId = new Map(channels.map((channel) => [channel.id, channel]));
  const shorts = shortNames(channels);
  const paths = new Map<string, { path: string; short: string }>();
  const resolve = (channel: Channel, depth = 0): { path: string; short: string } => {
    const known = paths.get(channel.id);
    if (known) return known;
    const parent = channel.parentId && depth < 10 ? byId.get(channel.parentId) : undefined;
    const above = parent && resolve(parent, depth + 1);
    const names = {
      path: above ? `${above.path}/${channel.name}` : channel.name,
      short: above && parent ? [above.short, shorts.get(parent.id)].filter(Boolean).join('/') : '',
    };
    paths.set(channel.id, names);
    return names;
  };
  for (const channel of channels) resolve(channel);
  return paths;
};

// 学年ごとに分ける。1人は1つの学年のグループにだけ入っている。
const sectionsOf = (users: User[], groups: UserGroup[]) => {
  const grades = new Map(
    groups
      .filter(({ type }) => type === 'grade')
      .flatMap(({ name, members }) => members.map(({ id }) => [id, `@${name}`] as const)),
  );
  return new Map(users.map(({ id, bot }) => [id, bot ? 'Bot' : (grades.get(id) ?? 'その他')]));
};

export const buildDirectory = (
  users: User[],
  channels: Channel[],
  stamps: StampEntry[],
  groups: UserGroup[],
): Directory => {
  const paths = channelPaths(channels);
  const userMap = new Map(users.map((user) => [user.id, userRef(user)]));
  const channelMap = new Map(
    channels.map(({ id, topic, archived, children }) => [
      id,
      { id, path: '', short: '', ...paths.get(id), topic, archived, children },
    ]),
  );
  const stampMap = new Map(
    stamps.map(
      ({ id, name, fileId, creatorId, createdAt }) => [id, { id, name, fileId, creatorId, createdAt }] as const,
    ),
  );
  const sections = sectionsOf(users, groups);
  return {
    users: userMap,
    icons: new Map(users.map((user) => [user.id, user.iconFileId])),
    channels: channelMap,
    stamps: stampMap,
    groups: new Map(groups.map((group) => [group.id, group])),
    userByName: byName([...userMap.values()].map((user) => [user.name, user] as const)),
    channelByPath: byName([...channelMap.values()].map((channel) => [channel.path, channel] as const)),
    stampByName: byName([...stampMap.values()].map((stamp) => [stamp.name, stamp] as const)),
    groupByName: byName(groups.map((group) => [group.name, group] as const)),
    sections,
    sectionByName: byName([...new Set(sections.values())].map((section) => [section, section] as const)),
  };
};

const cache = new Cache<Directory>({ ttl: 300, maxEntries: 1 });

// 名前の一覧は5分ごとに裏で取り直す。traQが止まっていても、手元の一覧で表示を続ける。
export const getDirectory = () =>
  cache.get('', async () => {
    const [users, channels, stamps, groups] = await Promise.all([
      traq.users(),
      traq.channels(),
      traq.stamps(),
      traq.groups(),
    ]);
    return buildDirectory(users, channels, stamps, groups);
  });
