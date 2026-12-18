import { Badge, Group, Title } from '@mantine/core';
import { type FC, useMemo } from 'react';
import type { UserGroup } from 'traq-bot-ts';
import { Card } from '@/components/Card';
import { Container, ContainerTitle } from '@/components/containers/Container';
import { GroupIcon } from '@/components/icons/GroupIcon';
import { UserRankingView } from '@/components/rankings/UserRanking';
import { dateRangeToQuery, useDateRangePicker } from '@/composables/useDateRangePicker';
import { useMessages } from '@/hooks/useMessages';
import { useStamps } from '@/hooks/useStamps';

type Props = {
  groupName: string;
  group?: UserGroup;
};

export const GroupDetail: FC<Props> = ({ groupName, group }) => {
  const range = useDateRangePicker('last-30-days');
  const dates = range.value && dateRangeToQuery(range.value);
  // 3つの集計はグループに依存しないため、メンバー一覧と並行取得して同じ集合で絞り込む。
  const posts = useMessages({ target: 'count', groupBy: 'user', orderBy: 'target', order: 'desc', ...dates });
  const given = useStamps({ groupBy: 'user', orderBy: 'count', order: 'desc', ...dates });
  const received = useStamps({ groupBy: 'messageUser', orderBy: 'count', order: 'desc', ...dates });
  const members = useMemo(() => new Set(group?.members.map((m) => m.id)), [group]);
  const limit = group ? Math.min(members.size, 20) : 6;
  const messages = useMemo(
    () => posts.messages.filter((row) => members.has(row.user)).slice(0, limit),
    [posts.messages, members, limit],
  );
  const gave = useMemo(
    () => given.stamps.filter((row) => members.has(row.user)).slice(0, limit),
    [given.stamps, members, limit],
  );
  const got = useMemo(
    () =>
      received.stamps
        .filter((row) => members.has(row.messageUser))
        .slice(0, limit)
        .map(({ messageUser, count }) => ({ user: messageUser, count })),
    [received.stamps, members, limit],
  );

  return (
    <Container>
      <ContainerTitle actions={range.render()}>
        <GroupIcon className="size-8" />
        <div className="ml-4 text-2xl font-bold">@{groupName}</div>
      </ContainerTitle>
      <Card>
        <Group justify="space-between" mb="sm">
          <Title order={2} size="h4">
            グループ内投稿数ランキング
          </Title>
          <Badge color="gray" variant="outline">
            選択期間
          </Badge>
        </Group>
        <UserRankingView loading={!group || posts.loading} data={messages} limit={limit} />
      </Card>
      <Card>
        <Group justify="space-between" mb="sm">
          <Title order={2} size="h4">
            グループ内スタンプ数ランキング
          </Title>
          <Badge color="gray" variant="outline">
            選択期間
          </Badge>
        </Group>
        <div className="grid sm:grid-cols-2 max-sm:ranking-stack gap-4">
          <div>
            <h3 className="font-semibold mb-2">つけたスタンプ</h3>
            <UserRankingView loading={given.loading} data={gave} limit={limit} />
          </div>
          <div>
            <h3 className="font-semibold mb-2">もらったスタンプ</h3>
            <UserRankingView loading={received.loading} data={got} limit={limit} />
          </div>
        </div>
      </Card>
    </Container>
  );
};
