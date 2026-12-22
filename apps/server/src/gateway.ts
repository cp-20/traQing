import {
  getChannelMessageRanking,
  getChannelStampsRanking,
  getGaveMessageStampsRanking,
  getMessageContents,
  getMessages,
  getMessagesRanking,
  getMessagesTimeline,
  getRecap,
  getRecapHighlights,
  getRecapYearStats,
  getReceivedMessageStampsRanking,
  getStampRanking,
  getStamps,
  getStampsMeanUsage,
  getSubscriptionRanking,
  getTagRanking,
  getUserGroupRanking,
} from '@traq-ing/database';
import { memorize, memorizeWithKey, purgeCache } from '@/cache';
import { api } from '@/traQ/api';

const getAuthHeader = (token: string) => ({ headers: { Authorization: `Bearer ${token}` } });

export const getMe = memorize(10, async (token: string) => {
  const res = await api.users.getMe(getAuthHeader(token));
  if (!res.ok) throw new Error('Failed to fetch user');
  return res.data;
});

export const getSubscriptions = memorize(0, async (token: string) => {
  const res = await api.users.getMyChannelSubscriptions(getAuthHeader(token));
  if (!res.ok) throw new Error('Failed to fetch subscriptions');
  return res.data;
});

export const setSubscriptionLevel = async (token: string, channelId: string, level: number) => {
  const res = await api.users.setChannelSubscribeLevel(channelId, { level }, getAuthHeader(token));
  if (!res.ok) throw new Error('Failed to update subscription');
  return res.data;
};

export const getMessage = memorize(3600, async (messageId: string) => {
  const res = await api.messages.getMessage(messageId);
  if (!res.ok) throw new Error('Failed to fetch message');
  return res.data;
});

export const getUsers = memorize(3600, async () => {
  const res = await api.users.getUsers({ 'include-suspended': true });
  if (!res.ok) throw new Error('Failed to fetch users');
  return res.data;
});

export const getUserGroups = memorize(0, async () => {
  const res = await api.groups.getUserGroups();
  if (!res.ok) throw new Error('Failed to fetch user groups');
  return res.data;
});

export const getChannelSubscribers = memorize(0, async (channelId: string) => {
  const res = await api.channels.getChannelSubscribers(channelId);
  if (!res.ok) throw new Error('Failed to fetch channel');
  return res.data;
});

export const getChannels = memorize(0, async () => {
  const res = await api.channels.getChannels();
  if (!res.ok) throw new Error('Failed to fetch channels');
  return res.data.public;
});

export const getMessageStamps = memorize(0, async () => {
  const res = await api.stamps.getStamps();
  if (!res.ok) throw new Error('Failed to fetch stamps');
  return res.data;
});

export const getMessagesCached = memorizeWithKey(60, 'messages', getMessages);
export const getMessageContentsCached = memorizeWithKey(60, 'messageContents', getMessageContents);
export const getChannelMessageRankingCached = memorizeWithKey(60, 'channelMessageRanking', getChannelMessageRanking);
export const getMessagesRankingCached = memorizeWithKey(60, 'messagesRanking', getMessagesRanking);
export const getMessagesTimelineCached = memorizeWithKey(60, 'messagesTimeline', getMessagesTimeline);
export const getStampRankingCached = memorizeWithKey(60, 'stampRanking', getStampRanking);
export const getChannelStampsRankingCached = memorizeWithKey(60, 'channelStampsRanking', getChannelStampsRanking);
export const getGaveMessageStampsRankingCached = memorizeWithKey(
  60,
  'gaveMessageStampsRanking',
  getGaveMessageStampsRanking,
);
export const getReceivedMessageStampsRankingCached = memorizeWithKey(
  60,
  'receivedMessageStampsRanking',
  getReceivedMessageStampsRanking,
);
export const getUserGroupRankingCached = memorizeWithKey(60, 'userGroupRanking', getUserGroupRanking);
export const getTagRankingCached = memorizeWithKey(60, 'tagRanking', getTagRanking);
export const getSubscriptionRankingCached = memorizeWithKey(60, 'subscriptionRanking', getSubscriptionRanking);
export const getStampsCached = memorizeWithKey(60, 'stamps', getStamps);
export const getStampsMeanUsageCached = memorizeWithKey(60, 'stampsMeanUsage', getStampsMeanUsage);

const getRecapCached = memorizeWithKey(60, 'recap', getRecap, 256);
const getRecapYearStatsCached = memorizeWithKey(300, 'recapYearStats', getRecapYearStats, 8);
export const getRecapHighlightsCached = memorizeWithKey(60, 'recapHighlights', getRecapHighlights, 256);

type RecapQuery = Parameters<typeof getRecap>[0];
export const getPersonalRecap = async (query: RecapQuery) => {
  const { givenStamps, receivedStamps, ...recap } = await getRecapCached(query);
  return {
    ...recap,
    givenStampCount: givenStamps.length,
    receivedStampCount: receivedStamps.length,
    givenStamps: givenStamps.slice(0, 10),
    receivedStamps: receivedStamps.slice(0, 10),
  };
};

export const getRecapComparison = async (query: RecapQuery) => {
  const [recap, stats] = await Promise.all([getRecapCached(query), getRecapYearStatsCached(query.year)]);
  const rank = (field: keyof typeof recap.current) => {
    const value = recap.current[field];
    return value === 0 ? null : stats[field].filter((other) => other > value).length + 1;
  };
  const byRatio = (stamps: typeof recap.givenStamps, direction: 'given' | 'received') =>
    stamps
      .flatMap((s) => {
        const mean = stats.means.get(s.stamp)?.[direction];
        return mean ? [{ ...s, ratio: s.count / mean }] : [];
      })
      .sort((a, b) => b.ratio - a.ratio)
      .slice(0, 10);
  return {
    ranks: {
      messages: rank('messages'),
      characters: rank('characters'),
      given: rank('given'),
      received: rank('received'),
    },
    givenStamps: byRatio(recap.givenStamps, 'given'),
    receivedStamps: byRatio(recap.receivedStamps, 'received'),
  };
};

export const forgotCaches = () => {
  purgeCache('recap');
  purgeCache('recapHighlights');
  purgeCache('recapYearStats');
  purgeCache('messages');
  purgeCache('messageContents');
  purgeCache('channelMessageRanking');
  purgeCache('messagesRanking');
  purgeCache('messagesTimeline');
  purgeCache('stampRanking');
  purgeCache('channelStampsRanking');
  purgeCache('gaveMessageStampsRanking');
  purgeCache('receivedMessageStampsRanking');
  purgeCache('userGroupRanking');
  purgeCache('tagRanking');
  purgeCache('subscriptionRanking');
  purgeCache('stamps');
  purgeCache('stampsMeanUsage');
};
