import type { MessagesQuery, StampsQuery } from '@traq-ing/database';
import clsx from 'clsx';
import type { FC } from 'react';
import { Fragment, useMemo } from 'react';
import { RankingItemSkeleton } from '@/components/rankings';
import { UserRankingItem } from '@/components/rankings/user';
import { type DateRange, dateRangeToQuery } from '@/composables/useDateRangePicker';
import { useMessages } from '@/hooks/useMessages';
import { useUsersData } from '@/hooks/useServerData';
import { useStamps } from '@/hooks/useStamps';

type RankingViewProps = {
  loading: boolean;
  data: { user: string; count: number }[];
  limit: number;
};

export const UserRankingView: FC<RankingViewProps> = ({ loading, data, limit }) => {
  useUsersData();
  if (loading && data.length === 0) {
    return (
      <div className="traqing-ranking-loading flex flex-col" aria-busy="true">
        {[...Array(limit)].map((_, i) => (
          <RankingItemSkeleton key={i} rank={i + 1} variant="user" />
        ))}
      </div>
    );
  }

  return (
    <div className={clsx('flex flex-col', loading && 'opacity-80')}>
      {data.map((m, i) => (
        <Fragment key={m.user}>
          <UserRankingItem userId={m.user} rank={i + 1} value={m.count} rate={m.count / data[0].count} />
        </Fragment>
      ))}
    </div>
  );
};

export type MessagesUserRankingProps = {
  range?: DateRange;
  channelId?: string;
  limit?: number;
};
export const MessagesUserRanking: FC<MessagesUserRankingProps> = ({ range, channelId, limit }) => {
  const query = useMemo(
    () =>
      ({
        channelId,
        target: 'count',
        groupBy: 'user',
        orderBy: 'target',
        order: 'desc',
        limit: limit ?? 10,
        ...(range && dateRangeToQuery(range)),
      }) satisfies MessagesQuery,
    [range, channelId, limit],
  );
  const { messages, loading } = useMessages(query);

  return <UserRankingView loading={loading} data={messages} limit={limit ?? 10} />;
};

export type StampsUserRankingProps = {
  range?: DateRange;
  stampId?: string;
  channelId?: string;
  limit?: number;
};

export const StampsGaveUserRanking: FC<StampsUserRankingProps> = ({ range, stampId, channelId, limit }) => {
  const query = useMemo(
    () =>
      ({
        stampId,
        channelId,
        groupBy: 'user',
        orderBy: 'count',
        order: 'desc',
        limit: limit ?? 10,
        ...(range && dateRangeToQuery(range)),
      }) satisfies StampsQuery,
    [range, stampId, channelId, limit],
  );
  const { stamps, loading } = useStamps(query);

  return <UserRankingView loading={loading} data={stamps} limit={limit ?? 10} />;
};

export const StampsReceivedUserRanking: FC<StampsUserRankingProps> = ({ range, stampId, channelId, limit }) => {
  const query = useMemo(
    () =>
      ({
        stampId,
        channelId,
        groupBy: 'messageUser',
        orderBy: 'count',
        order: 'desc',
        limit: limit ?? 10,
        ...(range && dateRangeToQuery(range)),
      }) satisfies StampsQuery,
    [range, stampId, channelId, limit],
  );
  const { stamps, loading } = useStamps(query);

  return (
    <UserRankingView
      loading={loading}
      data={stamps.map((s) => ({ user: s.messageUser, count: s.count }))}
      limit={limit ?? 10}
    />
  );
};
