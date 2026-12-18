import type { GetMessagesResult, MessagesQuery } from '@traq-ing/database';
import useSWR from 'swr';
import { client } from '@/features/api';

type Result<Q extends MessagesQuery> = Awaited<GetMessagesResult<Q>>;

export const normalizeMessagesQuery = <Q extends MessagesQuery>(query: Q) => ({
  ...query,
  after: query.after?.toISOString(),
  before: query.before?.toISOString(),
  isBot: query.isBot?.toString(),
  limit: query.limit?.toString(),
  offset: query.offset?.toString(),
});

export const fetchMessages = async <Q extends MessagesQuery>(query: Q) => {
  const res = await client.messages.$get({
    query: normalizeMessagesQuery(query),
  });
  if (!res.ok) throw new Error(`messages ${res.status}`);
  return (await res.json()) as Result<Q>;
};

const empty: never[] = [];

export const useMessages = <Q extends MessagesQuery>(query: Q, enabled = true) => {
  const { data, isLoading } = useSWR(enabled ? ['messages', query] : null, () => fetchMessages(query), {
    keepPreviousData: true,
    revalidateOnFocus: false,
  });
  return { messages: data ?? empty, loading: isLoading };
};

export const useMessagesByMultipleQueries = <Q extends MessagesQuery>(queries: Q[]) => {
  const { data, isLoading } = useSWR(
    queries.length ? ['messages/series', queries] : null,
    () => Promise.all(queries.map((query) => fetchMessages(query).catch(() => empty))),
    { revalidateOnFocus: false },
  );
  return { messages: data ?? empty, loading: isLoading };
};
