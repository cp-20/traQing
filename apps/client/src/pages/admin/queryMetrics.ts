import type { LoaderFunctionArgs } from 'react-router';

export type QueryMetric = {
  id: string;
  method: string;
  path: string;
  query: string;
  count: number;
  totalDurationMs: number;
  averageDurationMs: number;
  p99DurationMs: number;
  histogram: Array<{ label: string; count: number }>;
};

export type Limit = '10' | '20' | '50' | '100';
export type Period = '15m' | '1h' | '6h' | '24h' | '7d' | 'all';
export type SortBy = 'count' | 'totalDurationMs' | 'averageDurationMs' | 'p99DurationMs';
export type SortOrder = 'asc' | 'desc';

export type MetricFilters = { limit: Limit; period: Period; sortBy: SortBy; sortOrder: SortOrder };
export const defaults: MetricFilters = { limit: '20', period: '24h', sortBy: 'totalDurationMs', sortOrder: 'desc' };

const periodMs: Record<Exclude<Period, 'all'>, number> = {
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};

const getPeriodQuery = (period: Period) => {
  if (period === 'all') return {};
  const now = new Date();
  return {
    after: new Date(now.getTime() - periodMs[period]).toISOString(),
    before: now.toISOString(),
  };
};

export const fetchMetrics = async ({ limit, period, sortBy, sortOrder }: MetricFilters, signal: AbortSignal) => {
  const params = new URLSearchParams({ limit, sortBy, order: sortOrder });
  const { after, before } = getPeriodQuery(period);
  if (after && before) {
    params.set('after', after);
    params.set('before', before);
  }
  try {
    const res = await fetch(`/api/admin/query-metrics?${params}`, { signal });
    if (!res.ok) throw new Error('集計の取得に失敗しました');
    return { metrics: (await res.json()) as QueryMetric[] };
  } catch (error) {
    return { error: error instanceof Error ? error.message : '集計の取得に失敗しました' };
  }
};

// 初期データを待たずに画面を開く。リクエストはルートの読み込みと並行して進む。
export const queryMetricsLoader = ({ request }: LoaderFunctionArgs) => ({
  initial: fetchMetrics(defaults, request.signal),
});
