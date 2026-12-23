import type { Metric } from '@/shared/types';
import { DAY } from '@/shared/time';
import { sql } from './client';

export const metricBuckets = [50, 100, 250, 500, 1000, 2500, 5000];
export const metricLabels = [...metricBuckets.map((limit) => `<${limit}ms`), '≥5000ms'];

type Sample = { path: string; query: string; durationMs: number; status: number; measuredAt: number };

const queue: Sample[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

export const flushMetrics = async () => {
  clearTimeout(timer);
  timer = undefined;
  const samples = queue.splice(0);
  if (samples.length === 0) return;
  await sql`
    INSERT INTO api_query_measurements (method, path, query, duration_ms, status, measured_at)
    SELECT 'GET', path, query, duration, status, to_timestamp(at / 1000.0) AT TIME ZONE 'UTC'
    FROM jsonb_to_recordset(${samples.map(({ path, query, durationMs, status, measuredAt }) => ({ path, query, duration: durationMs, status, at: measuredAt }))}::jsonb)
      AS samples (path text, query text, duration float8, status int, at float8)`;
};

// 応答を待たせないよう、計測値は溜めてからまとめて書く。
export const recordMetric = (sample: Sample) => {
  if (queue.length >= 1000) return;
  queue.push(sample);
  timer ??= setTimeout(() => {
    flushMetrics().catch((error) => console.error('[metrics] 計測値を保存できませんでした', error));
  }, 5000);
};

export const deleteOldMetrics = () =>
  sql`DELETE FROM api_query_measurements WHERE measured_at < ${new Date(Date.now() - 30 * DAY)}`;

const sortColumns = { count: 2, total: 3, average: 4, p99: 5 } as const;
export type MetricSort = keyof typeof sortColumns;

export const listMetrics = async (
  after: number,
  sort: MetricSort,
  descending: boolean,
  limit: number,
): Promise<Metric[]> => {
  // 期間の違いだけのクエリは1つにまとめる。
  const rows: [string, string, number, number, number, number, number[]][] = await sql`
    SELECT path, normalized, count(*)::int, sum(duration_ms), avg(duration_ms),
           percentile_cont(0.99) WITHIN GROUP (ORDER BY duration_ms),
           array_agg(width_bucket(duration_ms, ${sql.array(metricBuckets, 'float8')}))::int[]
    FROM (
      SELECT path, duration_ms, coalesce((
        SELECT string_agg(param, '&' ORDER BY param) FROM unnest(string_to_array(query, '&')) AS param
        WHERE split_part(param, '=', 1) NOT IN ('before', 'after', 'period', 'limit', 'offset')
      ), '') AS normalized
      FROM api_query_measurements WHERE measured_at >= ${new Date(after)}
    ) AS samples GROUP BY 1, 2
    ORDER BY ${sql.unsafe(String(sortColumns[sort] + 1))} ${descending ? sql`DESC` : sql`ASC`} LIMIT ${limit}`.values();
  return rows.map(([path, query, count, totalMs, averageMs, p99Ms, cells]) => {
    const histogram = new Array<number>(metricBuckets.length + 1).fill(0);
    for (const cell of cells) histogram[cell] = (histogram[cell] ?? 0) + 1;
    return { path, query, count, totalMs, averageMs, p99Ms, histogram };
  });
};
