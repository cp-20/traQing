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

// 山の下の短い日付。年や日の変わり目では、どこで変わったかを書く。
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

// 押したときに絞り込む期間。時間ごとの図では、絞り込めないので変えない。
const periodOf = ({ start, end }: TrendColumn, bucket: Bucket) =>
  bucket === 'hour' ? undefined : (periodFromDays(dayOf(start), dayOf(end - 1)) as Period);

// 図を描く幅の上限。画像の大きさを選ぶのに使う。
const fullWidth = 1290;

const Pile = ({ trend }: { trend: TrendView }) => {
  const { width, bucket, columns } = trend;
  const href = useHref();
  const { filter, setFilter } = useApp();
  const { pointed, listeners } = usePointed();
  const stamps = useMemo(
    () => columns.flatMap((column) => column.stamps.map((item) => ({ ...item, column }))),
    [columns],
  );
  return (
    <div class="trend-scroll">
      <div class="trend" style={{ '--width': width }} {...listeners}>
        <div class="pile">
          {stamps.map(({ stamp, count, column, wide, narrow }, index) => (
            <a
              key={`${column.start} ${stamp.id}`}
              data-at={index}
              href={href(stampPath(stamp.name), periodOf(column, bucket))}
              aria-label={`${spanLabel(column, bucket)} :${stamp.name}: ${formatCount(count)}件`}
              style={{
                '--wx': wide[0],
                '--wy': wide[1],
                '--ws': wide[2],
                '--nx': narrow[0],
                '--ny': narrow[1],
                '--ns': narrow[2],
              }}
            >
              <Stamp stamp={stamp} size={Math.round((wide[2] * fullWidth) / 100)} />
            </a>
          ))}
        </div>
        <div class="trend-dates" style={{ '--columns': columns.length }}>
          {columns.map((column, index) => {
            const label = startLabel(column.start, bucket, index === 0);
            const period = periodOf(column, bucket);
            return period ? (
              <button
                key={column.start}
                type="button"
                title={`${spanLabel(column, bucket)}に絞る`}
                onClick={() => setFilter({ ...filter, period })}
              >
                {label}
              </button>
            ) : (
              <span key={column.start}>{label}</span>
            );
          })}
        </div>
        <WhilePointed by={pointed}>
          {(index) => {
            const item = stamps[index];
            const [x, y, size] = item?.wide ?? [0, 0, 0];
            return (
              item && (
                <Tip x={(x + size / 2) / 100} top={`calc((100% - 28px) * ${y / 100})`}>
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

// 日ごとや月ごとに、ふだんより多く使われたスタンプを積もらせる。大きいほど、その間に多く使われた。
export const StampTrend = () => {
  const { filter } = useApp();
  const query = useQuery('trend', filterParams(filter));
  return (
    <div class="panel">
      <FigureHeader place={<FigureName icon="smile" name="すべてのスタンプ" />} value={query.data}>
        <span class="figure-legend">ふだんより多かったもの</span>
      </FigureHeader>
      <Load query={query} skeleton={<div class="trend bone" />}>
        {(trend) => (trend.count === 0 ? <Empty /> : <Pile trend={trend} />)}
      </Load>
    </div>
  );
};
