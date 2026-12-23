import { expect, test } from 'bun:test';
import { DAY } from '@/shared/time';
import { prepare } from './setup';

const { sql } = await prepare('metrics');
const { deleteOldMetrics, flushMetrics, listMetrics, recordMetric } = await import('@/server/db/metrics');

test('計測値をまとめて保存し、期間だけが違う問い合わせを1つにまとめる', async () => {
  const measuredAt = Date.now();
  for (const [query, durationMs] of [
    ['bots=0&period=30d', 10],
    ['bots=0&period=7d', 30],
    ['bots=1&period=7d', 5000],
  ] as const) {
    recordMetric({ path: '/api/q/overview', query, durationMs, status: 200, measuredAt });
  }
  await flushMetrics();
  // 溜まっていなければ何もしない。
  await flushMetrics();
  const metrics = await listMetrics(measuredAt - 1000, 'count', true, 10);
  expect(metrics.map(({ query, count, averageMs }) => [query, count, averageMs])).toEqual([
    ['bots=0', 2, 20],
    ['bots=1', 1, 5000],
  ]);
  expect(metrics[0]?.histogram).toEqual([2, 0, 0, 0, 0, 0, 0, 0]);
  expect(metrics[1]?.histogram.at(-1)).toBe(1);
  const [slowest] = await listMetrics(measuredAt - 1000, 'p99', true, 1);
  expect(slowest?.query).toBe('bots=1');
});

test('30日より前の計測値を消す', async () => {
  recordMetric({ path: '/old', query: '', durationMs: 1, status: 200, measuredAt: Date.now() - 31 * DAY });
  await flushMetrics();
  await deleteOldMetrics();
  const [row] = await sql`SELECT count(*)::int AS count FROM api_query_measurements WHERE path = '/old'`;
  expect(row.count).toBe(0);
});
