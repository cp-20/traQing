import { useCallback } from 'react';
import type { Channel } from 'traq-bot-ts';
import { useChannelsData } from '@/hooks/useServerData';
import { findChannelId } from '@/utils/channelPath';
import { weakMemoize } from '@/utils/weakMemoize';

const emptyById = new Map<string, Channel>();
const getChannelsById = weakMemoize((channels: Channel[]) => new Map(channels.map((c) => [c.id, c])));

export const useChannels = (enabled = true) => {
  const { data: channels } = useChannelsData(enabled);
  const byId = channels ? getChannelsById(channels) : emptyById;

  const getChannel = useCallback((id: string) => byId.get(id), [byId]);
  const getChannelId = useCallback((fullname: string) => channels && findChannelId(channels, fullname), [channels]);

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
