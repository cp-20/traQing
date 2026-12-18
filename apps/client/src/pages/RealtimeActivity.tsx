import { Badge, Group, SimpleGrid, Stack, Title } from '@mantine/core';
import type { MessagesQuery } from '@traq-ing/database';
import { type FC, useMemo } from 'react';
import { Line } from 'react-chartjs-2';
import { Card } from '@/components/Card';
import { commonHoursChartOption, commonHoursQuery, getHourDataset, hours } from '@/components/hours/common';
import { TopReactedMessages } from '@/components/messages/TopReactedMessages';
import { MessagesChannelRanking } from '@/components/rankings/ChannelRanking';
import { dateRangeKinds, dateRangeToQuery } from '@/composables/useDateRangePicker';
import { useMessages } from '@/hooks/useMessages';

const OverallHourlyMessagesTimeline: FC<{ range: [Date, Date] }> = ({ range }) => {
  const query = useMemo(
    () =>
      ({
        ...commonHoursQuery,
        orderBy: 'date',
        order: 'asc',
        ...dateRangeToQuery(range),
      }) satisfies MessagesQuery,
    [range],
  );
  const { messages } = useMessages(query);
  const data = {
    labels: hours.map((h) => `${h}:00`),
    datasets: [
      {
        label: '投稿数',
        data: getHourDataset(messages),
      },
    ],
  };

  return <Line options={commonHoursChartOption} data={data} height={300} />;
};

export default function RealtimeActivity() {
  const realtimeRange = useMemo(() => dateRangeKinds['last-24-hours'].getRange(), []);
  return (
    <SimpleGrid cols={{ base: 1, xl: 2 }} spacing="md">
      <Card style={{ alignSelf: 'start' }}>
        <Group justify="space-between" mb="sm">
          <Title order={3} size="h4">
            盛り上がっている投稿
          </Title>
          <Badge color="gray" variant="outline">
            過去24時間
          </Badge>
        </Group>
        <TopReactedMessages range={realtimeRange} stampId={null} limit={5} />
      </Card>
      <Stack gap="md">
        <Card>
          <Group justify="space-between" mb="sm">
            <Title order={3} size="h4">
              投稿の流速
            </Title>
            <Badge color="gray" variant="outline">
              過去24時間
            </Badge>
          </Group>
          <div className="h-80">
            <OverallHourlyMessagesTimeline range={realtimeRange} />
          </div>
        </Card>
        <Stack gap="md">
          <Card>
            <Group justify="space-between" mb="sm">
              <Title order={3} size="h4">
                投稿チャンネル
              </Title>
              <Badge color="gray" variant="outline">
                過去24時間
              </Badge>
            </Group>
            <MessagesChannelRanking range={realtimeRange} limit={10} onlyTopUsers={false} />
          </Card>
        </Stack>
      </Stack>
    </SimpleGrid>
  );
}
