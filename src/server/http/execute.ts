import type { QueryName } from '@/shared/queries';
import { recordMetric } from '../db/metrics';
import { type Context, NotFound, runQuery } from '../views';
import { statusOf } from './errors';
import { isQueryName, parseParams } from './params';

// 計測の対象にしないもの。管理画面の自分自身と、集計を伴わないものを除く。
const unmeasured = new Set<QueryName>(['me', 'metrics', 'message', 'link', 'search']);

export const measured = async <T>(path: string, search: URLSearchParams, run: () => Promise<T>): Promise<T> => {
  const startedAt = performance.now();
  let status = 200;
  try {
    return await run();
  } catch (error) {
    status = statusOf(error);
    throw error;
  } finally {
    const sorted = new URLSearchParams(search);
    sorted.sort();
    recordMetric({
      path,
      query: sorted.toString(),
      durationMs: performance.now() - startedAt,
      status,
      measuredAt: Date.now(),
    });
  }
};

// 鍵 (名前?引数) の問い合わせを実行する。APIとHTMLの両方がここを通り、同じ検証と計測を受ける。
export const execute = async (name: string, search: URLSearchParams, context: Context): Promise<unknown> => {
  if (!isQueryName(name)) throw new NotFound();
  const params = parseParams(name, search);
  const run = () => runQuery(name, params, context);
  return unmeasured.has(name) ? run() : measured(`/q/${name}`, search, run);
};
