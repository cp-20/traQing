import type { StampsQuery } from '@traq-ing/database';
import useSWR from 'swr';
import { client } from '@/features/api';

type Result<Q extends StampsQuery> = {
  [K in Q extends { groupBy: infer U } ? (U extends undefined ? 'day' : U) : 'day']: string;
} & { count: number };

export const normalizeStampsQuery = <Q extends StampsQuery>(query: Q) => ({
  ...query,
  after: query.after?.toISOString(),
  before: query.before?.toISOString(),
  isBot: query.isBot?.toString(),
  limit: query.limit?.toString(),
  offset: query.offset?.toString(),
});

export const fetchStamps = async <Q extends StampsQuery>(query: Q) => {
  const res = await client.stamps.$get({
    query: normalizeStampsQuery(query),
  });
  if (!res.ok) throw new Error(`stamps ${res.status}`);
  return (await res.json()) as Result<Q>[];
};

const empty: never[] = [];

export const useStamps = <Q extends StampsQuery>(query: Q) => {
  const { data, isLoading } = useSWR(['stamps', query], () => fetchStamps(query), {
    keepPreviousData: true,
    revalidateOnFocus: false,
  });
  return { stamps: data ?? empty, loading: isLoading };
};

export const useStampsByMultipleQueries = <Q extends StampsQuery>(queries: Q[]) => {
  const { data, isLoading } = useSWR(
    queries.length ? ['stamps/series', queries] : null,
    () => Promise.all(queries.map((query) => fetchStamps(query).catch(() => empty))),
    { revalidateOnFocus: false },
  );
  return { stamps: data ?? empty, loading: isLoading };
};
