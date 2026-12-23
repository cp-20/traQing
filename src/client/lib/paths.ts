import type { Target } from '@/shared/types';

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

export const userPath = (name: string) => `/users/${encodeURIComponent(name)}`;
export const channelPath = (path: string) => `/channels/${encodePath(path)}`;
export const stampPath = (name: string) => `/stamps/${encodeURIComponent(name)}`;
export const tagPath = (name: string) => `/tags?tag=${encodeURIComponent(name)}`;
export const groupPath = (name: string) => `/groups/${encodeURIComponent(name)}`;

export const targetPath = (target: Target): string | undefined => {
  if (!target.ref) return undefined;
  if (target.type === 'user') return userPath(target.ref.name);
  if (target.type === 'channel') return channelPath(target.ref.path);
  if (target.type === 'stamp') return stampPath(target.ref.name);
  if (target.type === 'group') return groupPath(target.ref.name);
  return tagPath(target.ref.name);
};

export const targetName = (target: Target): string => {
  if (!target.ref)
    return {
      user: '不明なユーザー',
      channel: '削除されたチャンネル',
      stamp: '削除されたスタンプ',
      group: '削除されたグループ',
      tag: '',
    }[target.type];
  if (target.type === 'user') return target.ref.displayName;
  if (target.type === 'channel') return `#${target.ref.path}`;
  if (target.type === 'stamp') return `:${target.ref.name}:`;
  if (target.type === 'group') return `@${target.ref.name}`;
  return target.ref.name;
};
