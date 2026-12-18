import { ActionIcon, Button, CopyButton, Group, Select, Skeleton, Tooltip } from '@mantine/core';
import { IconCheck, IconChevronLeft, IconChevronRight, IconCopy } from '@tabler/icons-react';
import type { MessagesQuery, StampsQuery } from '@traq-ing/database';
import { type FC, useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import useSWR from 'swr';
import { Card } from '@/components/Card';
import { Container, ContainerTitle } from '@/components/containers/Container';
import { EffectIcon } from '@/components/icons/EffectIcon';
import { dateRangeToQuery, useDateRangePicker } from '@/composables/useDateRangePicker';
import { fetchMessages, normalizeMessagesQuery } from '@/hooks/useMessages';
import { useChannelsData, useUsersData } from '@/hooks/useServerData';
import { fetchStamps, normalizeStampsQuery } from '@/hooks/useStamps';
import { type APIKind, APIKindOptions, type LimitKind, limitKindOptions } from '@/pages/playground/model';
import { PlaygroundResult } from '@/pages/playground/PlaygroundResult';
import { loadFromQuery, type QueryState, saveToQuery } from '@/pages/playground/store';
import {
  type PlaygroundFilter,
  PlaygroundFilters,
  usePlaygroundFilters,
} from '@/pages/playground/usePlaygroundFilters';

export const PlaygroundPage: FC = () => {
  const [initial] = useState(loadFromQuery);
  const [apiKind, setApiKind] = useState<APIKind>(initial.apiKind ?? 'messages');
  const [limit, setLimit] = useState<LimitKind>('100');
  const [page, setPage] = useState(0);
  const filter = usePlaygroundFilters(apiKind);
  const datePicker = useDateRangePicker('last-30-days');
  const [initialized, setInitialized] = useState(initial.apiKind === null);
  // 集計結果に名前が必要な場合だけ、集計と並行して取得する。
  const { groupByKind } = filter.state;
  useUsersData(groupByKind === 'user' || groupByKind === 'messageUser' || groupByKind === 'message');
  useChannelsData(groupByKind === 'channel' || groupByKind === 'message');

  useEffect(() => {
    if (initialized) {
      saveToQuery(apiKind, {
        ...filter.state,
        limit,
        page,
        dateRangeType: datePicker.type,
        ...(datePicker.value && dateRangeToQuery(datePicker.value)),
      });
      return;
    }

    const { state } = initial;

    if (state.dateRangeType) datePicker.actions.setRange(state.dateRangeType, state.dateRange ?? undefined);
    if (state.limit) setLimit(state.limit);
    if (state.page) setPage(state.page);

    if (apiKind === 'messages') {
      const actions = filter.actions as PlaygroundFilter<'messages'>['reducer']['actions'];
      const { userId, channelId, botKind, groupByKind, orderByKind, orderKind } = state as QueryState<'messages'>;
      actions.userSelectReducer.actions.setUserId(userId);
      actions.channelSelectReducer.actions.setChannelId(channelId);
      if (botKind) actions.setBotKind(botKind);
      if (groupByKind) actions.setGroupByKind(groupByKind);
      if (orderByKind) actions.setOrderByKind(orderByKind);
      if (orderKind) actions.setOrderKind(orderKind);
    } else if (apiKind === 'stamps') {
      const actions = filter.actions as PlaygroundFilter<'stamps'>['reducer']['actions'];
      const { userId, channelId, messageUserId, stampId, botKind, groupByKind, orderByKind, orderKind } =
        state as QueryState<'stamps'>;
      actions.userSelectReducer.actions.setUserId(userId);
      actions.channelSelectReducer.actions.setChannelId(channelId);
      actions.messageUserSelectReducer.actions.setUserId(messageUserId);
      actions.stampPickerReducer.actions.setStampId(stampId);
      if (botKind) actions.setBotKind(botKind);
      if (groupByKind) actions.setGroupByKind(groupByKind);
      if (orderByKind) actions.setOrderByKind(orderByKind);
      if (orderKind) actions.setOrderKind(orderKind);
    }
    setInitialized(true);
  }, [
    initial,
    initialized,
    apiKind,
    filter.state,
    limit,
    page,
    datePicker.value,
    datePicker.type,
    datePicker.actions,
    filter.actions,
  ]);

  const query = useMemo(() => {
    return {
      ...filter.value,
      limit: Number.parseInt(limit, 10) + 1,
      offset: page * Number.parseInt(limit, 10),
      ...(datePicker.value && dateRangeToQuery(datePicker.value)),
    };
  }, [filter.value, limit, page, datePicker.value]);

  const {
    data: result,
    isLoading,
    error,
  } = useSWR(
    initialized ? ['playground', apiKind, query] : null,
    () => (apiKind === 'messages' ? fetchMessages(query as MessagesQuery) : fetchStamps(query as StampsQuery)),
    { keepPreviousData: true, revalidateOnFocus: false, shouldRetryOnError: false },
  );
  const loading = !initialized || isLoading;
  const hasPrev = page > 0;
  const hasNext = result && result.length > Number.parseInt(limit, 10);

  const normalizedQuery = useMemo(() => {
    if (apiKind === 'messages') return normalizeMessagesQuery(query as MessagesQuery);
    if (apiKind === 'stamps') return normalizeStampsQuery(query as StampsQuery);
  }, [apiKind, query]);
  const code = `const query = ${JSON.stringify(normalizedQuery, null, 2)};
const params = new URLSearchParams(query);
const result = await fetch(\`${location.origin}/api/${apiKind}?$\{params.toString()}\`).then((r) => r.json());
console.log(result);`;

  return (
    <Container>
      <ContainerTitle>
        <EffectIcon className="size-8" />
        <span className="ml-2 text-2xl font-bold">APIプレイグラウンド</span>
      </ContainerTitle>

      <Card className="w-full">
        <div className="flex flex-col gap-4">
          <div>
            <Select
              label="使用するAPI"
              data={APIKindOptions}
              value={apiKind}
              onChange={(v) => setApiKind(v as APIKind)}
              allowDeselect={false}
            />
          </div>
          <div className="grid grid-cols-2 max-md:grid-cols-1 gap-2">
            <PlaygroundFilters apiKind={apiKind} reducer={filter} />
            <Select
              label="取得件数"
              data={limitKindOptions}
              value={limit}
              onChange={(v) => setLimit(v as LimitKind)}
              allowDeselect={false}
            />
            <div>
              <div className="text-sm/[1.75] font-medium">取得期間</div>
              {datePicker.render({ buttonProps: { fullWidth: true } })}
            </div>
          </div>
        </div>
      </Card>

      <Card className="w-full">
        <div className="space-y-4">
          <div className="font-semibold">実行結果</div>
          <div className="flex gap-2">
            <Button variant="light" fullWidth disabled={!hasPrev || loading} onClick={() => setPage((p) => p - 1)}>
              <IconChevronLeft />
            </Button>
            <Button variant="light" fullWidth disabled={!hasNext || loading} onClick={() => setPage((p) => p + 1)}>
              <IconChevronRight />
            </Button>
          </div>
          {error ? (
            <div className="text-red-500">エラーが発生しました</div>
          ) : !result && !query.groupBy ? (
            <Skeleton h={84} aria-label="実行結果を読み込んでいます" />
          ) : !result ? (
            <div role="status" className="space-y-2">
              <span className="sr-only">実行結果を読み込んでいます</span>
              {Array.from({ length: Math.min(Number(limit), 12) + 1 }, (_, i) => (
                <Skeleton key={i} height={33} />
              ))}
            </div>
          ) : (
            <ErrorBoundary fallback={<div className="text-red-500">エラーが発生しました</div>}>
              <PlaygroundResult result={result.slice(0, Number.parseInt(limit, 10))} />
            </ErrorBoundary>
          )}
          <div className="flex gap-2">
            <Button variant="light" fullWidth disabled={!hasPrev || loading} onClick={() => setPage((p) => p - 1)}>
              <IconChevronLeft />
            </Button>
            <Button variant="light" fullWidth disabled={!hasNext || loading} onClick={() => setPage((p) => p + 1)}>
              <IconChevronRight />
            </Button>
          </div>
        </div>
      </Card>

      <Card className="w-full">
        <Group justify="space-between" mb="md">
          <div className="font-semibold">コード</div>
          <CopyButton value={code}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? 'コピーしました' : 'コピー'}>
                <ActionIcon variant="default" onClick={copy} aria-label="コードをコピー">
                  {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
        </Group>
        <pre className="traqing-code-block rounded-md p-4">
          <code className="text-wrap break-all">{code}</code>
        </pre>
      </Card>
    </Container>
  );
};
