import { SegmentedControl } from '@mantine/core';
import { type FC, useId, useState } from 'react';
import { Card } from '@/components/Card';
import type { Recap } from '@/hooks/useRecap';
import { formatCount } from './activity';

type BarsProps = { values: number[]; unit: '月' | '時' };

const Bars: FC<BarsProps> = ({ values, unit }) => {
  const name = useId();
  const maximum = Math.max(...values);
  const peak = values.indexOf(maximum);
  const [selected, setSelected] = useState(peak);
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered ?? selected;
  const label = (index: number) => (unit === '月' ? `${index + 1}月` : `${index}時台`);
  const interval = Math.ceil(10 ** Math.floor(Math.log10(maximum)) / 4);
  const half = Math.ceil(maximum / (2 * interval)) * interval;

  return (
    <div>
      <div className="flex items-baseline gap-2 tabular-nums mb-3" aria-live="polite">
        <strong className="recap-accent text-xl">{label(active)}</strong>
        <strong>{formatCount(values[active])}件</strong>
        {values[active] === maximum && <span className="recap-muted text-sm">最多</span>}
      </div>
      <div className="recap-chart" data-unit={unit}>
        <div className="recap-axis" aria-hidden>
          <span>{formatCount(half * 2)}</span>
          <span>{formatCount(half)}</span>
          <span>0</span>
        </div>
        <div
          className="recap-bars"
          onMouseLeave={() => setHovered(null)}
          role="radiogroup"
          aria-label={`${unit}別の件数`}
        >
          {values.map((value, index) => (
            <label
              key={index}
              className="recap-bar"
              data-active={active === index}
              onMouseEnter={() => setHovered(index)}
            >
              <input
                type="radio"
                name={name}
                aria-label={`${label(index)} ${formatCount(value)}件`}
                className="sr-only"
                checked={selected === index}
                onChange={() => {
                  setSelected(index);
                  setHovered(null);
                }}
              />
              <span className="recap-bar-fill" style={{ height: `${(value / (half * 2)) * 100}%` }} />
              <span className="recap-tick" aria-hidden>
                {unit === '月' ? `${index + 1}月` : index % 3 === 0 ? `${index}時` : ''}
              </span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ActivityCharts: FC<{ data: Recap; months: number[] }> = ({ data, months }) => {
  const series = [
    { value: 'messages', label: '投稿', values: months },
    { value: 'given', label: 'つけた反応', values: data.givenMonths },
    { value: 'received', label: 'もらった反応', values: data.receivedMonths },
  ].filter((s) => s.values.some(Boolean));
  const [metric, setMetric] = useState(series[0].value);
  const active = series.find((s) => s.value === metric) ?? series[0];
  return (
    <div className={data.current.messages > 0 ? 'recap-charts' : undefined}>
      <Card>
        <div className="recap-heading">
          <h2>月別の推移</h2>
          {series.length === 1 ? (
            <span className="recap-muted text-sm">{active.label}</span>
          ) : (
            <SegmentedControl
              aria-label="月別の集計対象"
              size="xs"
              value={active.value}
              onChange={setMetric}
              data={series.map(({ label, value }) => ({ label, value }))}
            />
          )}
        </div>
        <Bars key={active.value} values={active.values} unit="月" />
      </Card>
      {data.current.messages > 0 && (
        <Card>
          <div className="recap-heading">
            <h2>投稿した時間帯</h2>
            <span className="recap-muted text-sm">日本時間</span>
          </div>
          <Bars values={data.hours} unit="時" />
        </Card>
      )}
    </div>
  );
};
