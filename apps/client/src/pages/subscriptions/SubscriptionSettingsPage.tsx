import { Group, RingProgress, SegmentedControl, Skeleton, Stack, Text, Title } from '@mantine/core';
import type { MessagesQuery } from '@traq-ing/database';
import type { FC } from 'react';
import { useMemo, useState } from 'react';
import { Card } from '@/components/Card';
import { Container, ContainerTitle } from '@/components/containers/Container';
import { NotificationIcon } from '@/components/NotificationIcon';
import { MessagesChannelRankingWithSubscription } from '@/components/rankings/ChannelRanking';
import { type DateRange, dateRangeToQuery, useDateRangePicker } from '@/composables/useDateRangePicker';
import { useMessages } from '@/hooks/useMessages';
import { useSubscriptions } from '@/hooks/useSubscriptions';

const SubscriptionRate: FC<{ range?: DateRange }> = ({ range }) => {
  const { getSubscriptionLevel, subscriptions } = useSubscriptions();
  const query = useMemo(
    () =>
      ({
        target: 'count',
        groupBy: 'channel',
        orderBy: 'target',
        order: 'desc',
        ...(range && dateRangeToQuery(range)),
      }) satisfies MessagesQuery,
    [range],
  );
  const { messages, loading } = useMessages(query);
  if ((loading && !messages.length) || !subscriptions) return <Skeleton width={204} height={52} />;
  let allMessagesCount = 0;
  let subscribedCount = 0;
  for (const message of messages) {
    allMessagesCount += message.count;
    if (getSubscriptionLevel(message.channel) > 0) subscribedCount += message.count;
  }
  const rate = allMessagesCount === 0 ? 0 : (subscribedCount / allMessagesCount) * 100;
  const rateLabel = `${rate.toFixed(1)}%`;

  return (
    <Group gap="xs" wrap="nowrap" w={204}>
      <RingProgress size={52} thickness={5} sections={[{ value: rate, color: 'blue' }]} />
      <div>
        <Text size="xs" c="dimmed">
          購読率
        </Text>
        <Text size="sm" fw={700} className="tabular-nums" span>
          {rateLabel}
        </Text>{' '}
        <Text size="xs" c="dimmed" className="tabular-nums" span>
          {subscribedCount}/{allMessagesCount}
        </Text>
      </div>
    </Group>
  );
};

export const SubscriptionSettingsPage: FC = () => {
  const picker = useDateRangePicker('last-30-days');
  const [filter, setFilter] = useState<'all' | 'unread' | 'notify'>('all');
  const subscriptionFilter = filter === 'unread' ? 1 : filter === 'notify' ? 2 : undefined;
  return (
    <Container>
      <ContainerTitle actions={picker.render()}>
        <NotificationIcon level={2} className="size-8" />
        <span>通知管理</span>
      </ContainerTitle>

      <Card>
        <Stack gap="md">
          <Group justify="space-between">
            <Title order={2} size="h4">
              チャンネル
            </Title>
            <Group>
              <SegmentedControl
                value={filter}
                onChange={(v) => setFilter(v as typeof filter)}
                data={[
                  { value: 'all', label: 'すべて' },
                  { value: 'unread', label: '未読管理' },
                  { value: 'notify', label: '通知のみ' },
                ]}
              />
              <SubscriptionRate range={picker.value} />
            </Group>
          </Group>
          <MessagesChannelRankingWithSubscription
            limit={20}
            range={picker.value}
            subscriptionFilter={subscriptionFilter}
          />
        </Stack>
      </Card>
    </Container>
  );
};
