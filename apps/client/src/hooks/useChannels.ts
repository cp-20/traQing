import { useCallback } from 'react';
import type { Channel } from 'traq-bot-ts';
import { useChannelsData } from '@/hooks/useServerData';
import { weakMemoize } from '@/utils/weakMemoize';

type ChannelIndex = {
  byId: Map<string, Channel>;
  byNameAndParent: Map<string, Channel>;
};

const emptyChannelIndex: ChannelIndex = {
  byId: new Map(),
  byNameAndParent: new Map(),
};

const getChannelIndex = weakMemoize(
  (channels: Channel[]): ChannelIndex => ({
    byId: new Map(channels.map((c) => [c.id, c])),
    byNameAndParent: new Map(channels.map((c) => [`${c.name}:${c.parentId}`, c])),
  }),
);

export const useChannels = (enabled = true) => {
  const { data: channels } = useChannelsData(enabled);
  const { byId, byNameAndParent } = channels ? getChannelIndex(channels) : emptyChannelIndex;

  const getChannel = useCallback((id: string) => byId.get(id), [byId]);
  const getChannelId = useCallback(
    (fullname: string): string | undefined => {
      if (!channels) return undefined;

      let parentId: string | null = null;
      for (const name of fullname.split('/')) {
        parentId = byNameAndParent.get(`${name}:${parentId}`)?.id ?? null;
        if (!parentId) return undefined;
      }

      return parentId ?? undefined;
    },
    [channels, byNameAndParent],
  );

  const getChannelName = useCallback(
    (id: string): string | undefined => {
      if (!channels) return undefined;

      const channel = byId.get(id);
      if (!channel) return undefined;

      const parent = channel.parentId && byId.get(channel.parentId);
      if (parent) {
        return `${getChannelName(parent.id)}/${channel.name}`;
      }

      return channel.name;
    },
    [channels, byId],
  );

  const getSummedChannelName = useCallback(
    (id: string) => {
      const name = getChannelName(id);
      if (!name) return undefined;

      return name.replaceAll(/([^/])[^/]*\//g, '$1/');
    },
    [getChannelName],
  );

  return { channels, getChannel, getChannelId, getChannelName, getSummedChannelName };
};
