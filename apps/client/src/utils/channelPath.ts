import type { Channel } from 'traq-bot-ts';
import { weakMemoize } from './weakMemoize';

const channelKey = (name: string, parentId: string | null) => `${name}:${parentId}`;

const getChannelIndex = weakMemoize((channels: Channel[]) => {
  const byName = new Map<string, Channel>();
  const byLowerName = new Map<string, Channel>();
  for (const channel of channels) {
    byName.set(channelKey(channel.name, channel.parentId), channel);
    const lowerKey = channelKey(channel.name.toLowerCase(), channel.parentId);
    if (!byLowerName.has(lowerKey)) byLowerName.set(lowerKey, channel);
  }
  return { byName, byLowerName };
});

const walk = (index: Map<string, Channel>, path: string): string | undefined => {
  let parentId: string | null = null;
  for (const name of path.split('/')) {
    parentId = index.get(channelKey(name, parentId))?.id ?? null;
    if (!parentId) return undefined;
  }
  return parentId ?? undefined;
};

export const findChannelId = (channels: Channel[], path: string) => walk(getChannelIndex(channels).byName, path);

// URLのパスは大文字小文字を区別しない。パス全体の完全一致を優先する。
export const findChannelIdByUrlPath = (channels: Channel[], path: string) =>
  findChannelId(channels, path) ?? walk(getChannelIndex(channels).byLowerName, path.toLowerCase());
