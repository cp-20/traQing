import { type InferResponseType, parseResponse } from 'hono/client';
import useSWR from 'swr';
import type { CommonRecapComponentProps } from '@/components/recap/common';
import { client } from '@/features/api';

export type Recap = InferResponseType<typeof client.recap.$get, 200>;

const options = { revalidateOnFocus: false, shouldRetryOnError: false, dedupingInterval: 60_000 };
export const useRecap = ({ userId, year }: CommonRecapComponentProps) =>
  useSWR(
    ['recap', userId, year],
    () => parseResponse(client.recap.$get({ query: { userId, year: String(year) } })),
    options,
  );

export const useRecapComparison = ({ userId, year }: CommonRecapComponentProps, enabled: boolean) =>
  useSWR(
    enabled ? ['recap/comparison', userId, year] : null,
    () => parseResponse(client.recap.comparison.$get({ query: { userId, year: String(year) } })),
    options,
  );

export const useRecapHighlights = ({ userId, year }: CommonRecapComponentProps, stampId: string) =>
  useSWR(
    stampId ? ['recap/highlights', userId, year, stampId] : null,
    () => parseResponse(client.recap.highlights.$get({ query: { userId, year: String(year), stampId } })),
    options,
  );
