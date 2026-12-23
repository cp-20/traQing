import { useMemo } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import { type Bucket, type Period, periodFromDays } from '@/shared/period';
import { filterParams } from '@/shared/queries';
import { civil, dayOf, formatShortDay, hourOf } from '@/shared/time';
import type { TrendColumn, TrendView } from '@/shared/types';
import { useApp, useHref } from '../lib/app-context';
import { stampPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { usePointed } from '../lib/use-pointed';
import { FigureHeader, FigureName } from './figure';
import { Stamp } from './image';
import { Empty, Load } from './load';
import { Tip, WhilePointed } from './tip';

// 塔の下の短い日付。年や日の変わり目では、どこで変わったかを書く。
const startLabel = (start: number, bucket: Bucket, first: boolean) => {
  const { year, month } = civil(dayOf(start));
  if (bucket === 'day') return formatShortDay(dayOf(start));
  if (bucket === 'month') return first || month === 1 ? String(year) : `${month}月`;
  return first || hourOf(start) === 0 ? formatShortDay(dayOf(start)) : `${hourOf(start)}時`;
};

const spanLabel = ({ start, end }: TrendColumn, bucket: Bucket) => {
  const [first, last] = [dayOf(start), dayOf(end - 1)];
  if (bucket === 'hour') return `${formatShortDay(first)} ${hourOf(start)}時`;
  if (bucket === 'month') {
    const [from, to] = [civil(first), civil(last)];
    const name = `${from.year}年${from.month}月`;
    return from.year === to.year && from.month === to.month ? name : `${name}〜${to.year}年${to.month}月`;
  }
  return first === last ? formatShortDay(first) : `${formatShortDay(first)}〜${formatShortDay(last)}`;
};

type TowerProps = { column: TrendColumn; bucket: Bucket; first: boolean; at: number };

const Tower = ({ column, bucket, first, at }: TowerProps) => {
  const href = useHref();
  const { filter, setFilter } = useApp();
  const label = startLabel(column.start, bucket, first);
  // その日や月に期間を絞り込む。
  const narrow = () =>
    setFilter({ ...filter, period: periodFromDays(dayOf(column.start), dayOf(column.end - 1)) as Period });
  return (
    <li>
      <div class="tower">
        {column.stamps.map(({ stamp, count }, index) => (
          <a
            key={stamp.id}
            data-at={at + index}
            data-of={stamp.id}
            href={href(stampPath(stamp.name))}
            aria-label={`:${stamp.name}: ${formatCount(count)}件`}
          >
            <Stamp stamp={stamp} size={32} />
          </a>
        ))}
      </div>
      {bucket === 'hour' ? (
        <span class="tower-label">{label}</span>
      ) : (
        <button type="button" class="tower-label" title={`${spanLabel(column, bucket)}に絞る`} onClick={narrow}>
          {label}
        </button>
      )}
    </li>
  );
};

const Towers = ({ trend }: { trend: TrendView }) => {
  const { across, bucket, columns } = trend;
  const { pointed, listeners } = usePointed();
  const stamps = useMemo(
    () =>
      columns.flatMap((column, x) =>
        column.stamps.map((item, index) => ({
          ...item,
          column,
          x: (x + 0.5) / columns.length,
          side: (index % across) - (across - 1) / 2,
          row: Math.floor(index / across) + 1,
        })),
      ),
    [columns, across],
  );
  let at = 0;
  return (
    <div class="trend-scroll">
      <div class="trend" style={{ '--columns': columns.length, '--across': across }} {...listeners}>
        <ol>
          {columns.map((column, index) => {
            const first = at;
            at += column.stamps.length;
            return <Tower key={column.start} column={column} bucket={bucket} first={index === 0} at={first} />;
          })}
        </ol>
        <WhilePointed by={pointed}>
          {(index) => {
            const item = stamps[index];
            return (
              item && (
                <Tip
                  x={item.x}
                  left={`calc(${item.x * 100}% + var(--cell) * ${item.side})`}
                  top={`calc(100% - 28px - var(--cell) * ${item.row})`}
                >
                  <span>:{item.stamp.name}:</span>
                  <strong>{formatCount(item.count)}</strong>
                  <span>
                    {spanLabel(item.column, bucket)}
                    {item.times >= 1.5 && ` ふだんの${formatCount(item.times)}倍`}
                  </span>
                </Tip>
              )
            );
          }}
        </WhilePointed>
      </div>
    </div>
  );
};

// 日ごとや月ごとに、ふだんより多く使われたスタンプを積み上げる。高さは、その間に使われた数を表す。
export const StampTrend = () => {
  const { filter } = useApp();
  const query = useQuery('trend', filterParams(filter));
  return (
    <div class="panel">
      <FigureHeader place={<FigureName icon="smile" name="すべてのスタンプ" />} value={query.data}>
        <span class="figure-legend">ふだんより多かったもの</span>
      </FigureHeader>
      <Load query={query} skeleton={<div class="trend bone" />}>
        {(trend) => (trend.count === 0 ? <Empty /> : <Towers trend={trend} />)}
      </Load>
    </div>
  );
};
