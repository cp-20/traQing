import { Button, Skeleton } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { type FC, useMemo } from 'react';
import { Link, useOutletContext, useParams } from 'react-router';
import { getActivity, parseYear, yearInJapan } from '@/components/recap/activity';
import { ActivityCharts } from '@/components/recap/charts';
import { type CommonRecapComponentProps, Retry } from '@/components/recap/common';
import { HighlightedMessages } from '@/components/recap/messages';
import { PostCalendar } from '@/components/recap/post-calendar';
import { RecapChannels, RecapStamps } from '@/components/recap/stamps';
import { RecapStats } from '@/components/recap/stats';
import { UserAvatar } from '@/components/UserAvatar';
import { useRecap } from '@/hooks/useRecap';
import { useUsers } from '@/hooks/useUsers';
import type { UserContext } from '@/pages/users/UserGuard';
import '@/components/recap/recap.css';

const RecapContent: FC<CommonRecapComponentProps & { profile: string }> = ({ userId, year, profile }) => {
  const { data, error, mutate } = useRecap({ userId, year });
  const activity = useMemo(() => data && getActivity(year, data.days), [year, data]);
  if (error && !data) return <Retry onRetry={() => mutate()} />;
  if (!data || !activity) {
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">振り返りを読み込んでいます</span>
        <Skeleton height={152} />
        <Skeleton height={290} />
      </div>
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
      <RecapStats data={data} userId={userId} year={year} />
      <ActivityCharts data={data} months={activity.months} />
      {messages > 0 && <PostCalendar activity={activity} />}
      {(messages > 0 || given > 0) && <RecapChannels data={data} />}
      {(given > 0 || received > 0) && <RecapStamps userId={userId} year={year} data={data} />}
      {received > 0 && <HighlightedMessages userId={userId} year={year} data={data} />}
    </>
  );
};

export const YearlyRecapPage: FC = () => {
  const year = parseYear(useParams().year);
  const { userId } = useOutletContext<UserContext>();
  const { getUserFromId } = useUsers();
  const user = getUserFromId(userId);
  if (!user) return null;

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
    <div className="recap max-w-7xl mx-auto flex flex-col gap-5 pb-12">
      <header className="flex items-center gap-2 sm:gap-3 justify-between">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <UserAvatar user={user} size={56} loading="eager" className="shrink-0" />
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
      <RecapContent key={`${userId}-${year}`} profile={profile} userId={userId} year={year} />
    </div>
  );
};
