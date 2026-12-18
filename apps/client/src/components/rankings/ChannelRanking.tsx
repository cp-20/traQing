import { Button } from '@mantine/core';
import { useDidUpdate } from '@mantine/hooks';
import { IconChevronDown } from '@tabler/icons-react';
import type { MessagesQuery, StampsQuery } from '@traq-ing/database';
import clsx from 'clsx';
import type { FC } from 'react';
import { useMemo, useState } from 'react';
import { RankingItemSkeleton } from '@/components/rankings';
import { ChannelRankingItemWithSubscription, ChannelRankingItemWithUsers } from '@/components/rankings/channel';
import { type DateRange, dateRangeToQuery } from '@/composables/useDateRangePicker';
import { useChannels } from '@/hooks/useChannels';
import { useMessages } from '@/hooks/useMessages';
import { useChannelsData, useSubscriptionRanking, useUsersData } from '@/hooks/useServerData';
import { useStamps } from '@/hooks/useStamps';
import { useSubscriptions } from '@/hooks/useSubscriptions';

type RankingViewProps = {
  range?: DateRange;
  loading: boolean;
  data: { channel: string; count: number }[];
  limit: number;
  onlyTopUsers?: boolean;
};

const RankingView: FC<RankingViewProps> = ({ range, loading, data, limit, onlyTopUsers = true }) => {
  useChannelsData();
  useUsersData();
  if (loading && data.length === 0) {
    return (
      <div className="traqing-ranking-loading flex flex-col" aria-busy="true">
        {[...Array(limit)].map((_, i) => (
          <RankingItemSkeleton key={i} rank={i + 1} variant={onlyTopUsers ? undefined : 'members'} />
        ))}
      </div>
    );
  }

  return (
    <div className={clsx('flex flex-col', loading && 'opacity-80')}>
      {data.map((row, i) => (
        <ChannelRankingItemWithUsers
          key={row.channel}
          pending={loading}
          range={range}
          channelId={row.channel}
          rank={i + 1}
          value={row.count}
          rate={row.count / data[0].count}
          onlyTop={onlyTopUsers}
        />
      ))}
    </div>
  );
};

export type MessagesChannelRankingProps = {
  range?: DateRange;
  userId?: string;
  limit?: number;
  onlyTopUsers?: boolean;
  subscriptionFilter?: 1 | 2;
};

export const MessagesChannelRanking: FC<MessagesChannelRankingProps> = ({ range, userId, limit, onlyTopUsers }) => {
  const query = useMemo(
    () =>
      ({
        userId,
        target: 'count',
        groupBy: 'channel',
        orderBy: 'target',
        order: 'desc',
        limit: limit ?? 10,
        ...(range && dateRangeToQuery(range)),
      }) satisfies MessagesQuery,
    [range, userId, limit],
  );
  const { messages, loading } = useMessages(query);

  return (
    <RankingView range={range} loading={loading} data={messages} limit={limit ?? 10} onlyTopUsers={onlyTopUsers} />
  );
};

export const MessagesChannelRankingWithSubscription: FC<MessagesChannelRankingProps> = ({
  range,
  userId,
  limit,
  subscriptionFilter,
}) => {
  const initialLimit = limit ?? 20;
  const [visibleLimit, setVisibleLimit] = useState(initialLimit);
  const { getChannelName } = useChannels();
  const { getSubscriptionLevel, setSubscriptionLevel } = useSubscriptions();
  const query = useMemo(
    () =>
      ({
        userId,
        target: 'count',
        groupBy: 'channel',
        orderBy: 'target',
        order: 'desc',
        ...(range && dateRangeToQuery(range)),
      }) satisfies MessagesQuery,
    [range, userId],
  );
  const { messages, loading } = useMessages(query);
  useDidUpdate(() => {
    setVisibleLimit(initialLimit);
  }, [initialLimit, range, userId, subscriptionFilter]);

  const { filteredMessages, hasMore } = useMemo(() => {
    const messagesWithExtra = Iterator.from(messages.entries())
      .filter(
        ([, message]) =>
          subscriptionFilter === undefined || getSubscriptionLevel(message.channel) === subscriptionFilter,
      )
      .take(visibleLimit + 1)
      .map(([index, message]) => ({ ...message, rank: index + 1 }))
      .toArray();

    return {
      filteredMessages: messagesWithExtra.slice(0, visibleLimit),
      hasMore: messagesWithExtra.length > visibleLimit,
    };
  }, [messages, getSubscriptionLevel, subscriptionFilter, visibleLimit]);
  const totalMessagesCount = useMemo(
    () =>
      Iterator.from(messages.values())
        .filter(
          (message) => subscriptionFilter === undefined || getSubscriptionLevel(message.channel) === subscriptionFilter,
        )
        .reduce((total, message) => total + message.count, 0),
    [messages, getSubscriptionLevel, subscriptionFilter],
  );

  if (loading && filteredMessages.length === 0) {
    return (
      <div className="flex flex-col">
        {[...Array(initialLimit)].map((_, i) => (
          <RankingItemSkeleton key={i} rank={i + 1} variant="subscription" />
        ))}
      </div>
    );
  }

  return (
    <div className={clsx('space-y-2', loading && 'opacity-80')}>
      <div className="flex flex-col">
        {filteredMessages.map((row) => (
          <ChannelRankingItemWithSubscription
            key={row.channel}
            channelName={getChannelName(row.channel)}
            channelId={row.channel}
            currentLevel={getSubscriptionLevel(row.channel)}
            setSubscriptionLevel={setSubscriptionLevel}
            rank={row.rank}
            value={row.count}
            rate={totalMessagesCount === 0 ? 0 : row.count / totalMessagesCount}
          />
        ))}
      </div>
      {hasMore && (
        <div className="flex justify-center pt-2">
          <Button
            variant="light"
            leftSection={<IconChevronDown size={16} />}
            onClick={() => setVisibleLimit((current) => current + initialLimit)}
          >
            もっと表示
          </Button>
        </div>
      )}
    </div>
  );
};

export type ChannelStampsRankingProps = {
  range?: DateRange;
  stampId?: string;
  gaveUserId?: string;
  receivedUserId?: string;
  limit?: number;
};

export const StampsChannelRanking: FC<ChannelStampsRankingProps> = ({
  range,
  stampId,
  gaveUserId,
  receivedUserId,
  limit,
}) => {
  const query = useMemo(
    () =>
      ({
        stampId,
        userId: gaveUserId,
        messageUserId: receivedUserId,
        groupBy: 'channel',
        orderBy: 'count',
        order: 'desc',
        limit: limit ?? 10,
        ...(range && dateRangeToQuery(range)),
      }) satisfies StampsQuery,
    [range, stampId, gaveUserId, receivedUserId, limit],
  );
  const { stamps, loading } = useStamps(query);

  return <RankingView range={range} loading={loading} data={stamps} limit={limit ?? 10} />;
};

type SubscribersChannelRankingProps = {
  limit?: number;
};

export const SubscribersChannelRanking: FC<SubscribersChannelRankingProps> = ({ limit }) => {
  const { data: ranking, isLoading } = useSubscriptionRanking('channel');

  return (
    <RankingView
      loading={isLoading}
      data={ranking?.slice(0, limit ?? 10).map((r) => ({ channel: r.group, count: r.count })) ?? []}
      limit={limit ?? 10}
    />
  );
};
