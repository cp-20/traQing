import { Button, Skeleton } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { type FC, lazy, useMemo } from 'react';
import { Link, useOutletContext, useParams } from 'react-router';
import { NearViewport } from '@/components/NearViewport';
import { getActivity, parseYear, yearInJapan } from '@/components/recap/activity';
import { ActivityCharts } from '@/components/recap/charts';
import { type CommonRecapComponentProps, Retry } from '@/components/recap/common';
import { PostCalendar } from '@/components/recap/post-calendar';
import { RecapChannels, RecapStamps } from '@/components/recap/stamps';
import { RecapStats } from '@/components/recap/stats';
import { UserAvatar } from '@/components/UserAvatar';
import { useRecap } from '@/hooks/useRecap';
import { useChannelsData, useMessageStampsData } from '@/hooks/useServerData';
import type { UserContext } from '@/pages/users/UserGuard';
import '@/components/recap/recap.css';

const HighlightedMessages = lazy(() => import('@/components/recap/messages'));

const RecapContent: FC<CommonRecapComponentProps & { profile: string }> = ({ userId, year, profile }) => {
  const { data, error, mutate } = useRecap({ userId, year });
  // ランキングの名前解決を個人集計と並行して開始する。各リストと同じSWRキーを使う。
  useChannelsData();
  useMessageStampsData();
  const activity = useMemo(() => data && getActivity(year, data.days), [year, data]);
  if (error && !data) return <Retry onRetry={() => mutate()} />;
  const stats = <RecapStats data={data} userId={userId} year={year} />;
  if (!data || !activity) {
    return (
      <>
        {stats}
        <div role="status" className="recap-charts">
          <span className="sr-only">振り返りを読み込んでいます</span>
          <Skeleton className="recap-chart-skeleton" />
          <Skeleton className="recap-chart-skeleton" />
        </div>
        <Skeleton className="recap-calendar-skeleton" />
      </>
    );
  }
  const { messages, given, received } = data.current;
  if (!messages && !given && !received) {
    return (
      <div className="text-center py-12 space-y-4">
        <p>{year}年の投稿やリアクションはありません。</p>
        <Button component={Link} to={profile} variant="default">
          ユーザーページへ
        </Button>
      </div>
    );
  }
  return (
    <>
      {stats}
      <ActivityCharts data={data} months={activity.months} />
      {messages > 0 && <PostCalendar activity={activity} />}
      {(messages > 0 || given > 0) && <RecapChannels data={data} />}
      {(given > 0 || received > 0) && <RecapStamps userId={userId} year={year} data={data} />}
      {received > 0 && (
        <section className="recap-highlights">
          <div className="recap-heading">
            <h2>注目の投稿</h2>
            <span className="recap-muted text-sm">{year}年にもらったリアクション順</span>
          </div>
          <NearViewport fallback={<Skeleton height={60 + Math.min(data.highlights.length, 3) * 172} />}>
            <HighlightedMessages userId={userId} year={year} data={data} />
          </NearViewport>
        </section>
      )}
    </>
  );
};

export const YearlyRecapPage: FC = () => {
  const year = parseYear(useParams().year);
  const { user } = useOutletContext<UserContext>();

  const profile = `/users/${encodeURIComponent(user.name)}`;
  const current = yearInJapan();
  if (!year) {
    return (
      <div className="text-center py-12 space-y-4">
        <p>年は4桁で指定してください。</p>
        <Button component={Link} to={`${profile}/recap/${current}`} variant="default">
          {current}年の振り返りへ
        </Button>
      </div>
    );
  }
  return (
    <div className="recap max-w-6xl mx-auto flex flex-col gap-4 pb-12">
      <header className="flex items-center gap-2 sm:gap-3 justify-between">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <UserAvatar user={user} size={48} loading="eager" className="shrink-0" />
          <div className="min-w-0">
            <Link className="recap-muted block truncate text-sm hover:underline" to={profile}>
              @{user.name}
            </Link>
            <h1 className="text-xl sm:text-2xl font-bold">{year}年の振り返り</h1>
          </div>
        </div>
        <nav aria-label="振り返りの年" className="flex gap-1 sm:gap-2 shrink-0">
          {year > 1000 && (
            <Button
              component={Link}
              variant="default"
              to={`${profile}/recap/${year - 1}`}
              aria-label={`${year - 1}年の振り返り`}
            >
              <IconChevronLeft size={18} aria-hidden />
              <span className="hidden sm:inline ml-1">{year - 1}年</span>
            </Button>
          )}
          {year < current && (
            <Button
              component={Link}
              variant="default"
              to={`${profile}/recap/${year + 1}`}
              aria-label={`${year + 1}年の振り返り`}
            >
              <span className="hidden sm:inline mr-1">{year + 1}年</span>
              <IconChevronRight size={18} aria-hidden />
            </Button>
          )}
        </nav>
      </header>
      <RecapContent key={`${user.id}-${year}`} profile={profile} userId={user.id} year={year} />
    </div>
  );
};
