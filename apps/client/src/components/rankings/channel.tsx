import { ActionIcon, Skeleton } from '@mantine/core';
import type { MessagesQuery } from '@traq-ing/database';
import { type FC, useCallback, useMemo } from 'react';
import { ChannelIcon } from '@/components/icons/ChannelIcon';
import { useNearViewport } from '@/components/NearViewport';
import { NotificationIcon } from '@/components/NotificationIcon';
import {
  RankingItem,
  RankingItemBar,
  RankingItemRank,
  RankingItemSkeleton,
  RankingItemValue,
  RankingItemWithLink,
} from '@/components/rankings';
import { UserAvatar } from '@/components/UserAvatar';
import { type DateRange, dateRangeToQuery } from '@/composables/useDateRangePicker';
import { useChannels } from '@/hooks/useChannels';
import { useMessages } from '@/hooks/useMessages';
import { useUsers } from '@/hooks/useUsers';

export type ChannelRankingItemProps = {
  channelId: string;
  rank: number;
  value: number;
  rate?: number;
};

export const ChannelRankingItem: FC<ChannelRankingItemProps> = ({ channelId, rank, value, rate }) => {
  const { getChannelName } = useChannels();

  const channel = getChannelName(channelId);
  if (channel === undefined) return <RankingItemSkeleton rank={rank} showIcon={false} />;

  return (
    <RankingItemWithLink to={`/channels/${getChannelName(channelId)}`}>
      {rate && <RankingItemBar rate={rate} />}
      <RankingItemRank rank={rank} />
      <span className="min-w-0 flex-1 truncate font-medium">#{channel}</span>
      <RankingItemValue value={value} />
    </RankingItemWithLink>
  );
};

export type ChannelRankingItemWithUsersProps = {
  range?: DateRange;
  channelId: string;
  rank: number;
  value: number;
  rate?: number;
  onlyTop?: boolean;
  pending?: boolean;
};

export const ChannelRankingItemWithUsers: FC<ChannelRankingItemWithUsersProps> = ({
  range,
  channelId,
  rank,
  value,
  rate,
  onlyTop,
  pending,
}) => {
  const { ref, visible } = useNearViewport<HTMLSpanElement>();
  const { getUserFromId, users } = useUsers();
  const { getChannelName } = useChannels();
  const query = useMemo(
    () =>
      ({
        channelId,
        groupBy: 'user',
        orderBy: 'target',
        order: 'desc',
        limit: onlyTop ? 1 : undefined,
        ...(range && dateRangeToQuery(range)),
      }) satisfies MessagesQuery,
    [channelId, range, onlyTop],
  );
  // 期間変更中に旧ランキングのチャンネルへ新期間のリクエストを送らない。
  const { messages, loading } = useMessages(query, visible && !pending);
  const firstUser = messages.length > 0 ? getUserFromId(messages[0]?.user) : undefined;

  const icon = firstUser ? (
    <UserAvatar user={firstUser} size={24} />
  ) : !visible || loading || users === undefined ? (
    <Skeleton circle w={24} height={24} />
  ) : (
    <div className="size-6" />
  );

  return (
    <RankingItemWithLink to={`/channels/${getChannelName(channelId)}`}>
      {rate && <RankingItemBar rate={rate} />}
      <RankingItemRank rank={rank} />
      <span ref={ref} className="flex-none">
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 @2xl:flex-row flex-col @2xl:items-center @2xl:gap-2 gap-1 justify-between">
        <div className="min-w-0 truncate font-semibold">
          {getChannelName(channelId) ? `#${getChannelName(channelId)}` : <Skeleton h={16} />}
        </div>
        {!onlyTop && (
          <div className="flex flex-none min-h-5 items-center -space-x-1">
            {(!visible || loading || users === undefined) &&
              messages.length === 0 &&
              new Array(10).fill(0).map((_, i) => (
                <div key={i} style={{ zIndex: 10 - i }}>
                  <Skeleton circle w={20} height={20} className="border-2 border-white dark:border-[#242424]" />
                </div>
              ))}
            {messages.slice(0, 10).map((m, i, arr) => {
              const user = getUserFromId(m.user);
              return (
                <div key={m.user} style={{ zIndex: arr.length - i }}>
                  {user ? (
                    <UserAvatar
                      user={user}
                      size={20}
                      className="border-2 border-white bg-white dark:border-[#242424] dark:bg-[#242424]"
                      title={`${user.displayName} (@${user.name.split('#')[0]})`}
                    />
                  ) : (
                    <Skeleton circle w={20} height={20} className="border-2 border-white dark:border-[#242424]" />
                  )}
                </div>
              );
            })}
            {messages.length > 10 && (
              <div>
                <div className="ml-2 text-xs font-medium grid place-content-center text-gray-400">
                  +{messages.length - 10}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <RankingItemValue value={value} />
    </RankingItemWithLink>
  );
};

export type ChannelRankingItemWithSubscriptionProps = {
  channelName?: string;
  channelId: string;
  currentLevel: number;
  setSubscriptionLevel: (channelId: string, level: 0 | 1 | 2) => void | Promise<void>;
  rank: number;
  value: number;
  rate?: number;
};

export const ChannelRankingItemWithSubscription: FC<ChannelRankingItemWithSubscriptionProps> = ({
  channelName,
  channelId,
  currentLevel,
  setSubscriptionLevel,
  rank,
  value,
  rate,
}) => {
  const handleClick = useCallback(
    () => setSubscriptionLevel(channelId, ((currentLevel + 1) % 3) as 0 | 1 | 2),
    [setSubscriptionLevel, channelId, currentLevel],
  );

  return (
    <RankingItem>
      <RankingItemRank rank={rank} />
      <ActionIcon
        variant="transparent"
        className="flex-none text-text-primary hover:text-text-primary"
        onClick={handleClick}
      >
        <NotificationIcon level={currentLevel} />
      </ActionIcon>
      <span className="flex-none">
        <ChannelIcon />
      </span>
      <div className="flex min-w-0 flex-1">
        <div className="min-w-0 truncate font-semibold">{channelName ?? <Skeleton h={16} />}</div>
      </div>
      <RankingItemValue value={value} />
      {rate && <div className="hidden flex-none text-sm tabular-nums sm:block">({(rate * 100).toFixed(2)}%)</div>}
    </RankingItem>
  );
};
