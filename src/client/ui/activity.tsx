import { useState } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import { hasPrevious } from '@/shared/period';
import type { ActivityView, Compared, Lifetime } from '@/shared/types';
import { useApp } from '../lib/app-context';
import { axisWidth } from '../lib/chart';
import type { Query } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { RollingCount } from './count';
import { Heatmap } from './heatmap';
import { Icon, type IconName } from './icon';
import { Label } from './label';
import { Load, Retry } from './load';
import { Panel } from './panel';
import { ChangeRow, Standing } from './ranking';
import { TimeChart } from './time-chart';

type Name = { label: string; short?: string; icon: IconName };

export type SeriesKey = ActivityView['series'][number]['key'];

export const seriesNames: Record<SeriesKey, Name> = {
  posts: { label: '投稿', icon: 'message' },
  stamps: { label: 'スタンプ', icon: 'smile' },
  given: { label: 'つけたスタンプ', short: 'つけた', icon: 'given' },
  received: { label: 'もらったスタンプ', short: 'もらった', icon: 'received' },
};

export const MetricLabel = ({ label, short, icon }: Name) => (
  <span class="metric-label">
    <Icon name={icon} size={16} />
    <Label text={label} short={short} />
  </span>
);

// comparedは、前の期間と比べる数か。
export type Fact = { label: string; icon: IconName; compared?: boolean; value?: Compared | { count: number } };

type Props = {
  query: Query<ActivityView>;
  keys: SeriesKey[];
  // 期間によらない、これまでの合計と順位。
  lifetime?: Partial<Record<SeriesKey, Lifetime>>;
  // 推移を持たない数。
  facts?: Fact[];
};

// 件数がそのまま切り替えになる。選んだものの推移と、曜日と時刻の分布を並べる。
export const Activity = ({ query, keys, lifetime, facts = [] }: Props) => {
  const [selected, setSelected] = useState(keys[0]);
  const choices = useFlip<HTMLDivElement>(selected);
  const { data } = query;
  // 全期間では、比べる相手がなく、これまでの合計も上の件数と同じになる。
  const alone = !hasPrevious(useApp().filter.period);
  const series = data?.series.find(({ key }) => key === selected);
  if (!data && query.error !== undefined) return <Retry onRetry={query.retry} />;
  return (
    <section class="activity" aria-label="活動の推移">
      <div class="panel activity-main">
        <div
          class="metrics"
          data-single={keys.length === 1 || undefined}
          data-facts={facts.length || undefined}
          data-alone={alone || undefined}
          style={{ '--metrics': keys.length }}
        >
          <div ref={choices} class="metric-choices" role="radiogroup" aria-label="表示する件数">
            {keys.map((key) => {
              const item = data?.series.find((candidate) => candidate.key === key);
              const total = lifetime?.[key];
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={key === selected}
                  class="metric"
                  aria-busy={query.stale}
                  onClick={() => setSelected(key)}
                >
                  {keys.length > 1 && key === selected && <i class="metric-mark" data-key="mark" />}
                  <MetricLabel {...seriesNames[key]} />
                  <span class="metric-value">
                    {item ? (
                      <RollingCount value={item.data.total} />
                    ) : (
                      <span class="bone" style={{ width: 96, height: 24 }} />
                    )}
                    <ChangeRow value={item && { count: item.data.total, previous: item.previous }} />
                  </span>
                  {lifetime !== undefined && (
                    <span class="metric-lifetime">
                      {total && (
                        <>
                          {!alone && <span>全期間 {formatCount(total.count)}</span>}
                          {total.rank && (
                            <span title="全期間の順位">
                              <Standing value={total.rank} />
                            </span>
                          )}
                        </>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {facts.map(({ label, icon, compared, value }) => (
            <div key={label} class="fact" aria-busy={query.stale}>
              <MetricLabel label={label} icon={icon} />
              <strong>
                {value ? formatCount(value.count) : <span class="bone" style={{ width: 48, height: 18 }} />}
              </strong>
              {compared && <ChangeRow value={value && 'previous' in value ? value : undefined} />}
            </div>
          ))}
        </div>
        <Load query={query} skeleton={<div class="chart bone" />}>
          {(view) =>
            series && (
              <TimeChart
                {...view}
                counts={series.data.counts}
                label={seriesNames[series.key].label}
                axis={Math.max(...view.series.map(({ data: { counts } }) => axisWidth(counts)))}
              />
            )
          }
        </Load>
      </div>
      <Panel title="曜日と時刻" class="activity-side">
        <Load query={query} skeleton={<div class="heatmap-skeleton bone" />}>
          {() => series && <Heatmap week={series.data.week} label={seriesNames[series.key].label} />}
        </Load>
      </Panel>
    </section>
  );
};
