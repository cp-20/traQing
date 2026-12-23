import { formatCount } from '@/shared/format';
import type { Metric } from '@/shared/types';
import { useTitle } from '../lib/app-context';
import { useQuery } from '../lib/query';
import { useSearchState } from '../lib/use-search-state';
import { Empty, Load } from '../ui/load';
import { Segmented } from '../ui/tabs';

const periods = [
  { value: '15m', label: '15分' },
  { value: '1h', label: '1時間' },
  { value: '6h', label: '6時間' },
  { value: '24h', label: '24時間' },
  { value: '7d', label: '7日間' },
  { value: 'all', label: '全期間' },
] as const;

const columns = [
  { key: 'count', label: '回数' },
  { key: 'total', label: '累計' },
  { key: 'average', label: '平均' },
  { key: 'p99', label: 'p99' },
] as const;

const formatMs = (value: number) =>
  value >= 1000 ? `${(value / 1000).toFixed(2)}s` : `${value.toFixed(value < 10 ? 1 : 0)}ms`;

const Histogram = ({ metric, buckets }: { metric: Metric; buckets: string[] }) => {
  const max = Math.max(...metric.histogram);
  return (
    <ul class="histogram">
      {metric.histogram.map((count, index) => (
        <li key={index}>
          <span>{buckets[index]}</span>
          <i style={{ width: `${(count / max) * 100}%` }} />
          <span>{formatCount(count)}</span>
        </li>
      ))}
    </ul>
  );
};

const MetricsPage = () => {
  const { search, update } = useSearchState();
  const period = periods.find(({ value }) => value === search.get('range'))?.value ?? '24h';
  const sort = columns.find(({ key }) => key === search.get('sort'))?.key ?? 'total';
  const order = search.get('order') === 'asc' ? 'asc' : 'desc';
  const query = useQuery('metrics', { period, sort, order, limit: 100 });
  useTitle('クエリ計測');
  return (
    <>
      <h1 class="sr-only">クエリ計測</h1>
      <section class="panel">
        <header id="page-header" class="panel-header">
          <Segmented
            label="集計期間"
            value={period}
            options={[...periods]}
            onChange={(range) => update({ range: range === '24h' ? undefined : range })}
          />
        </header>
        <Load query={query} skeleton={<div class="bone" style={{ height: 480 }} />}>
          {({ rows, buckets }) =>
            rows.length === 0 ? (
              <Empty />
            ) : (
              <div class="table-wrap">
                <table class="table table-metrics">
                  <colgroup>
                    <col />
                    <col span={columns.length} class="number-column" />
                    <col class="histogram-column" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">問い合わせ</th>
                      {columns.map(({ key, label }) => (
                        <th
                          key={key}
                          scope="col"
                          class="number"
                          aria-sort={key === sort ? (order === 'asc' ? 'ascending' : 'descending') : undefined}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              update({ sort: key, order: key === sort && order === 'desc' ? 'asc' : undefined })
                            }
                          >
                            {label}
                          </button>
                        </th>
                      ))}
                      <th scope="col">分布</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((metric) => (
                      <tr key={`${metric.path}?${metric.query}`}>
                        <th scope="row">
                          {metric.path}
                          <ul class="metric-query">
                            {[...new URLSearchParams(metric.query)].map(([key, value]) => (
                              <li key={key}>
                                <span>{key}</span> {value}
                              </li>
                            ))}
                          </ul>
                        </th>
                        <td class="number">{formatCount(metric.count)}</td>
                        <td class="number">{formatMs(metric.totalMs)}</td>
                        <td class="number">{formatMs(metric.averageMs)}</td>
                        <td class="number">{formatMs(metric.p99Ms)}</td>
                        <td>
                          <Histogram metric={metric} buckets={buckets} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          }
        </Load>
      </section>
    </>
  );
};

export default MetricsPage;
