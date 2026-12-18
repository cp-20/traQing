import { Button, Group, Paper, SimpleGrid, Skeleton, Stack, Text, Title } from '@mantine/core';
import { IconArrowDownRight, IconArrowRight, IconArrowUpRight, IconMinus } from '@tabler/icons-react';
import type { ComponentProps, FC, ReactNode } from 'react';
import { lazy, useMemo } from 'react';
import { Link } from 'react-router';
import { Card } from '@/components/Card';
import { NearViewport } from '@/components/NearViewport';
import { PeriodBadge } from '@/components/PeriodBadge';
import { RankingItemSkeleton } from '@/components/rankings';
import { MessagesChannelRanking } from '@/components/rankings/ChannelRanking';
import { StampRanking } from '@/components/rankings/StampRanking';
import { MessagesUserRanking } from '@/components/rankings/UserRanking';
import { Stat, StatSkeleton } from '@/components/stats';
import { UserStats } from '@/components/stats/UserStats';
import { UserAvatar } from '@/components/UserAvatar';
import { type DateRange, dateRangeToQuery, useDateRangePicker } from '@/composables/useDateRangePicker';
import { useMessages } from '@/hooks/useMessages';
import { useMeData } from '@/hooks/useServerData';
import { useStamps } from '@/hooks/useStamps';

type DashboardSectionProps = {
  title: string;
  children: ReactNode;
};

const DashboardSection: FC<DashboardSectionProps> = ({ title, children }) => (
  <Stack gap="sm">
    <div>
      <Title order={2} size="h4">
        {title}
      </Title>
    </div>
    {children}
  </Stack>
);

const ProfileSkeleton: FC = () => (
  <Paper p="md" radius="sm" withBorder className="h-32">
    <Stack gap="sm">
      <Group justify="space-between">
        <Skeleton h={22} w={112} />
        <Skeleton h={30} w={64} />
      </Group>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Group wrap="nowrap" miw={0}>
          <Skeleton circle h={56} w={56} />
          <div className="flex-1">
            <Skeleton h={20} w={160} mb={8} />
            <Skeleton h={14} w={96} />
          </div>
        </Group>
      </Group>
    </Stack>
  </Paper>
);

type PeriodProps = { userId: string; range?: DateRange; previous?: DateRange };

const PeriodMessages: FC<PeriodProps> = ({ userId, range, previous }) => {
  const current = useMessages({ userId, target: 'count', ...(range && dateRangeToQuery(range)) });
  const prior = useMessages({ userId, target: 'count', ...(previous && dateRangeToQuery(previous)) });
  const label = '投稿数';
  if (current.loading || prior.loading) return <StatSkeleton label={label} periodKind="selected" />;
  return (
    <ProfileMetric
      label={label}
      value={current.messages[0]?.count ?? 0}
      previousValue={previous ? (prior.messages[0]?.count ?? 0) : undefined}
    />
  );
};

const PeriodStamps: FC<PeriodProps & { received?: boolean }> = ({ userId, range, previous, received }) => {
  const filter = received ? { messageUserId: userId } : { userId };
  const current = useStamps({ ...filter, ...(range && dateRangeToQuery(range)) });
  const prior = useStamps({ ...filter, ...(previous && dateRangeToQuery(previous)) });
  const label = received ? 'もらったスタンプ数' : 'つけたスタンプ数';
  if (current.loading || prior.loading) return <StatSkeleton label={label} periodKind="selected" />;
  return (
    <ProfileMetric
      label={label}
      value={current.stamps[0]?.count ?? 0}
      previousValue={previous ? (prior.stamps[0]?.count ?? 0) : undefined}
    />
  );
};

const ProfileMetric: FC<{ label: string; value: number; previousValue?: number }> = ({
  label,
  value,
  previousValue,
}) => {
  const trend = getTrend(value, previousValue);
  return (
    <Stat
      label={label}
      periodKind="selected"
      value={value.toLocaleString()}
      valueProps={{ className: 'tabular-nums' }}
      annotation={
        <Text size="sm" c={trend.color} fw={700} className="flex items-center tabular-nums">
          {trend.label}
          <trend.Icon size={14} stroke={2} />
        </Text>
      }
    />
  );
};

const ProfilePanel: FC<{ displayName: string; name: string; user: ComponentProps<typeof UserAvatar>['user'] }> = ({
  displayName,
  name,
  user,
}) => (
  <Card className="h-32">
    <Group justify="space-between" align="flex-start" mb="sm">
      <div className="min-w-0 flex-1 flex flex-col gap-3">
        <div className="traqing-stat-label text-sm font-semibold">プロフィール</div>
        <Group wrap="nowrap" miw={0}>
          <UserAvatar user={user} size={56} />
          <div className="min-w-0">
            <Title order={4} size="h4" className="truncate">
              {displayName}
            </Title>
            <Text c="dimmed" truncate>
              @{name}
            </Text>
          </div>
        </Group>
      </div>
      <Button
        component={Link}
        size="xs"
        variant="default"
        to={`/users/${encodeURIComponent(name)}`}
        style={{ flexShrink: 0 }}
      >
        詳細
      </Button>
    </Group>
  </Card>
);

const PeriodStatsView: FC<{ userId?: string; range?: DateRange }> = ({ userId, range }) => {
  const previous = useMemo(() => getPreviousRange(range), [range]);
  return (
    <SimpleGrid cols={{ base: 1, md: 3 }} spacing="xs">
      {userId ? (
        <>
          <PeriodMessages userId={userId} range={range} previous={previous} />
          <PeriodStamps userId={userId} range={range} previous={previous} />
          <PeriodStamps userId={userId} range={range} previous={previous} received />
        </>
      ) : (
        ['投稿数', 'つけたスタンプ数', 'もらったスタンプ数'].map((label) => (
          <StatSkeleton key={label} periodKind="selected" label={label} />
        ))
      )}
    </SimpleGrid>
  );
};

const RankingPanelSkeleton: FC<{ title: string }> = ({ title }) => (
  <Card className="traqing-ranking-loading" aria-busy="true">
    <Group justify="space-between" mb="sm">
      <Title order={3} size="h4">
        {title}
      </Title>
      <PeriodBadge kind="selected" />
    </Group>
    {[...Array(10)].map((_, i) => (
      <RankingItemSkeleton key={i} rank={i + 1} />
    ))}
  </Card>
);

const RealtimeActivity = lazy(() => import('./RealtimeActivity'));

export const Dashboard: FC = () => {
  const range = useDateRangePicker('last-7-days');
  const { data: me } = useMeData();

  return (
    <Stack gap="xl" w="100%" className="ranking-stack">
      <Group justify="space-between" align="center" gap="md">
        <div>
          <Title order={1} size="h2">
            ダッシュボード
          </Title>
        </div>
        {range.render()}
      </Group>

      <DashboardSection title="自分の情報">
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="xl:col-start-1 xl:row-start-1">
            {me ? <ProfilePanel displayName={me.displayName} name={me.name} user={me} /> : <ProfileSkeleton />}
          </div>
          <div className="xl:col-start-1 xl:row-start-2">
            <PeriodStatsView userId={me?.id} range={range.value} />
          </div>
          <div className="xl:col-start-2 xl:row-span-2 xl:row-start-1">
            <SimpleGrid cols={{ base: 1, xs: 2, md: 3 }} spacing="md">
              <UserStats userId={me?.id} />
            </SimpleGrid>
          </div>
        </div>
      </DashboardSection>

      <DashboardSection title="自分の活動">
        {me ? (
          <SimpleGrid cols={{ base: 1, lg: 3 }} spacing="md">
            <Card>
              <Group justify="space-between" mb="sm">
                <Title order={3} size="h4">
                  投稿先
                </Title>
                <PeriodBadge kind="selected" />
              </Group>
              <MessagesChannelRanking range={range.value} userId={me.id} />
            </Card>
            <Card>
              <Group justify="space-between" mb="sm">
                <Title order={3} size="h4">
                  使ったスタンプ
                </Title>
                <PeriodBadge kind="selected" />
              </Group>
              <StampRanking range={range.value} gaveUserId={me.id} />
            </Card>
            <Card>
              <Group justify="space-between" mb="sm">
                <Title order={3} size="h4">
                  もらったスタンプ
                </Title>
                <PeriodBadge kind="selected" />
              </Group>
              <StampRanking range={range.value} receivedUserId={me.id} />
            </Card>
          </SimpleGrid>
        ) : (
          <SimpleGrid cols={{ base: 1, lg: 3 }} spacing="md">
            <RankingPanelSkeleton title="投稿先" />
            <RankingPanelSkeleton title="使ったスタンプ" />
            <RankingPanelSkeleton title="もらったスタンプ" />
          </SimpleGrid>
        )}
      </DashboardSection>

      <DashboardSection title="全体の活動">
        <SimpleGrid cols={{ base: 1, xl: 3 }} spacing="md">
          <Card>
            <Group justify="space-between" mb="sm">
              <Title order={3} size="h4">
                投稿ユーザー
              </Title>
              <PeriodBadge kind="selected" />
            </Group>
            <MessagesUserRanking range={range.value} />
          </Card>
          <Card>
            <Group justify="space-between" mb="sm">
              <Title order={3} size="h4">
                投稿チャンネル
              </Title>
              <PeriodBadge kind="selected" />
            </Group>
            <MessagesChannelRanking range={range.value} />
          </Card>
          <Card>
            <Group justify="space-between" mb="sm">
              <Title order={3} size="h4">
                スタンプ
              </Title>
              <PeriodBadge kind="selected" />
            </Group>
            <StampRanking range={range.value} />
          </Card>
        </SimpleGrid>
      </DashboardSection>

      <DashboardSection title="リアルタイム">
        <NearViewport fallback={<Skeleton h={900} />}>
          <RealtimeActivity />
        </NearViewport>
      </DashboardSection>
    </Stack>
  );
};

const getPreviousRange = (range?: [Date, Date]): [Date, Date] | undefined => {
  if (!range) return undefined;
  const duration = range[1].getTime() - range[0].getTime();
  if (duration <= 0) return undefined;
  return [new Date(range[0].getTime() - duration), new Date(range[0].getTime())];
};

const getTrend = (value: number, previousValue?: number) => {
  if (previousValue === undefined) {
    return {
      color: 'gray',
      Icon: IconMinus,
      label: '比較なし',
    };
  }

  const diff = value - previousValue;
  const color = diff > 0 ? 'green' : diff < 0 ? 'red' : 'gray';
  const Icon = diff > 0 ? IconArrowUpRight : diff < 0 ? IconArrowDownRight : IconArrowRight;
  if (previousValue === 0) {
    return {
      color,
      Icon,
      label: diff === 0 ? '0.0%' : `${diff > 0 ? '+' : ''}${diff.toLocaleString()}`,
    };
  }

  const rate = (diff / previousValue) * 100;
  return {
    color,
    Icon,
    label: `${rate > 0 ? '+' : ''}${rate.toFixed(1)}%`,
  };
};
