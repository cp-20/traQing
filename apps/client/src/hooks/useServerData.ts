import { parseResponse } from 'hono/client';
import useSWR from 'swr';
import useImmutableSWR from 'swr/immutable';
import type { Channel, FileInfo, Message, MyUserDetail, Stamp, User, UserGroup } from 'traq-bot-ts';
import { client } from '@/features/api';

export const useSubscriptionsData = () => {
  return useSWR<{ channelId: string; level: number }[]>('/api/subscriptions', () =>
    parseResponse(client.subscriptions.$get()),
  );
};

export const useChannelMessagesRanking = () => {
  return useSWR<{ channel: string; count: number }[]>('/api/channel-messages-ranking', () =>
    parseResponse(client['channel-messages-ranking'].$get()),
  );
};

export const useMessagesRanking = () => {
  return useSWR<{ user: string; count: number }[]>('/api/messages-ranking', () =>
    parseResponse(client['messages-ranking'].$get()),
  );
};

export const useStampRanking = () => {
  return useSWR<{ stamp: string; count: number }[]>('/api/stamp-ranking', () =>
    parseResponse(client['stamp-ranking'].$get()),
  );
};

export const useChannelStampsRanking = () => {
  return useSWR<{ channel: string; count: number }[]>('/api/channel-stamps-ranking', () =>
    parseResponse(client['channel-stamps-ranking'].$get()),
  );
};

export const useGaveMessageStampsRanking = () => {
  return useSWR<{ user: string; count: number }[]>('/api/gave-stamps-ranking', () =>
    parseResponse(client['gave-stamps-ranking'].$get()),
  );
};

export const useReceivedMessageStampsRanking = () => {
  return useSWR<{ messageUser: string; count: number }[]>('/api/received-stamps-ranking', () =>
    parseResponse(client['received-stamps-ranking'].$get()),
  );
};

export const groupRankingQuery = (groupBy: 'user' | 'group') =>
  [
    `/api/group-ranking?groupBy=${groupBy}`,
    () => parseResponse(client['group-ranking'].$get({ query: { groupBy } })),
  ] as const;

export const tagRankingQuery = (groupBy: 'user' | 'tag') =>
  [
    `/api/tag-ranking?groupBy=${groupBy}`,
    () => parseResponse(client['tag-ranking'].$get({ query: { groupBy } })),
  ] as const;

export const useGroupRanking = (groupBy: 'user' | 'group') => useSWR(...groupRankingQuery(groupBy));
export const useTagRanking = (groupBy: 'user' | 'tag') => useSWR(...tagRankingQuery(groupBy));

export const useSubscriptionRanking = (groupBy: 'user' | 'channel') => {
  return useSWR<{ group: string; count: number }[]>(`/api/subscription-ranking?groupBy=${groupBy}`, () =>
    parseResponse(client['subscription-ranking'].$get({ query: { groupBy } })),
  );
};

export const useMessageData = (messageId: string) => {
  return useSWR<Message>(`/api/messages/${messageId}`, () =>
    parseResponse(
      client.messages[':id'].$get({
        param: { id: messageId },
      }),
    ),
  );
};

export const useMessagesTimelineData = () => {
  return useSWR<{ month: string; count: number }[]>('/api/messages-timeline', () =>
    parseResponse(client['messages-timeline'].$get()),
  );
};

export const useChannelSubscribersData = (channelId: string) => {
  return useSWR<string[]>(`/api/channels/${channelId}/subscribers`, () =>
    parseResponse(
      client.channels[':id'].subscribers.$get({
        param: { id: channelId },
      }),
    ),
  );
};

export const useChannelsData = (enabled = true) => {
  return useImmutableSWR<Channel[]>(enabled ? '/api/channels' : null, () => parseResponse(client.channels.$get()));
};

export const useGroupsData = () => {
  return useImmutableSWR<UserGroup[]>('/api/groups', () => parseResponse(client.groups.$get()));
};

export const useUsersData = (enabled = true) => {
  return useImmutableSWR<User[]>(enabled ? '/api/users' : null, () => parseResponse(client.users.$get()));
};

export const useMeData = () => {
  return useSWR<MyUserDetail>('/api/me', () => parseResponse(client.me.$get()));
};

export const useMessageStampsData = () => {
  return useImmutableSWR<Stamp[]>('/api/message-stamps', () => parseResponse(client['message-stamps'].$get()));
};

export type OpenGraph = {
  type: string;
  title: string;
  description?: string;
  image?: string;
  video?: string;
};
export const useOpenGraphData = (url: string) => {
  return useImmutableSWR<OpenGraph | null>(`/api/og?url=${encodeURIComponent(url)}`, () =>
    parseResponse(client.og.$get({ query: { url } })),
  );
};

export type FileMeta = Pick<
  FileInfo,
  'id' | 'name' | 'mime' | 'size' | 'isAnimatedImage' | 'thumbnails' | 'createdAt' | 'channelId' | 'uploaderId'
>;
// 画像が1枚だけかどうかで表示が変わるため、投稿内の全ファイルが揃ってから返す。
export const useFileMetas = (fileIds: string[]) => {
  return useImmutableSWR<FileMeta[]>(['/api/files/meta', ...fileIds], async () => {
    const metas = await Promise.all(
      fileIds.map((id) => parseResponse(client.files[':id'].meta.$get({ param: { id } }))),
    );
    return metas.filter((meta) => meta !== null) as FileMeta[];
  });
};
