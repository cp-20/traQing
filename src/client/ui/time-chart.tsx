import type { TargetedKeyboardEvent, TargetedMouseEvent, TargetedPointerEvent } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatCompact, formatCount } from '@/shared/format';
import { type Bucket, bucketStarts, type Period, periodFromDays } from '@/shared/period';
import { civil, dayFrom, dayOf } from '@/shared/time';
import { useApp } from '../lib/app-context';
import { bucketLabel, movingAverage, niceTicks, timeTicks } from '../lib/chart';
import { easeOut, isStill } from '../lib/motion';

type Props = {
  start: number;
  end: number;
  bucket: Bucket;
  partial: number | null;
  counts: number[];
  label: string;
  // 縦の目盛りの幅。切り替えても図の左端が動かないよう、呼び出し側で揃える。
  axis: number;
};

// これより多いと1本が細くなりすぎるので、線で描く。
const maxBars = 62;

const linePath = (values: (number | null)[], max: number, from = 0, to = values.length - 1) => {
  let path = '';
  let drawing = false;
  for (let index = from; index <= to; index++) {
    const value = values[index];
    if (value === null || value === undefined) {
      drawing = false;
      continue;
    }
    path += `${drawing ? 'L' : 'M'}${index + 0.5} ${(100 - (value / max) * 100).toFixed(2)}`;
    drawing = true;
  }
  return path;
};

const Lines = ({
  counts,
  max,
  partial,
  bucket,
}: { counts: number[]; max: number } & Pick<Props, 'partial' | 'bucket'>) => {
  const last = partial ?? counts.length - 1;
  const solid = partial === null ? last : last - 1;
  const area = `${linePath(counts, max, 0, solid)}L${solid + 0.5} 100L0.5 100Z`;
  return (
    <svg viewBox={`0 0 ${counts.length} 100`} preserveAspectRatio="none" aria-hidden="true">
      <path class="chart-area" d={area} />
      {bucket === 'day' ? (
        <>
          <path class="chart-line chart-line-faint" d={linePath(counts, max, 0, solid)} />
          <path class="chart-line" d={linePath(movingAverage(counts, partial), max)} />
        </>
      ) : (
        <>
          <path class="chart-line" d={linePath(counts, max, 0, solid)} />
          {partial !== null && partial > 0 && (
            <path class="chart-line chart-line-partial" d={linePath(counts, max, solid, last)} />
          )}
        </>
      )}
    </svg>
  );
};

// 線は形ごと変わるので、左から描き出す。枠と中身を逆向きに同じだけ動かすと、中身は止まったまま、見える範囲だけが広がる。
// どちらもtransformなので、毎コマ描き直さずに済む。
const reveal = (frame: Element) => {
  const slide = (element: Element | null, from: string) =>
    element?.animate([{ transform: `translateX(${from})` }, { transform: 'none' }], { duration: 450, easing: easeOut });
  slide(frame, '-100%');
  slide(frame.firstElementChild, '100%');
};

const Bars = ({ counts, max, partial }: { counts: number[]; max: number } & Pick<Props, 'partial'>) => (
  <div class="chart-bars" style={{ '--bars': counts.length }} aria-hidden="true">
    {counts.map((count, index) => (
      <i key={index} class={index === partial ? 'partial' : undefined} style={{ '--value': count / max }} />
    ))}
  </div>
);

// 幅を測らず割合だけで描くので、サーバーで描いた形が画面の幅によらずそのまま使える。
export const TimeChart = ({ start, end, bucket, partial, counts, label, axis }: Props) => {
  const { filter, setFilter } = useApp();
  const [active, setActive] = useState<number>();
  const starts = bucketStarts({ start, end, bucket });
  const ticks = niceTicks(Math.max(...counts));
  const max = ticks.at(-1) ?? 1;
  const known = partial === null ? counts.length : partial + 1;
  const peak = counts.indexOf(Math.max(...counts));
  const lines = useRef<HTMLDivElement>(null);
  // 値を読むために動かすたびに、図形まで描き直さない。
  const shapes = useMemo(
    () =>
      counts.length <= maxBars ? (
        <Bars counts={counts} max={max} partial={partial} />
      ) : (
        <div ref={lines} class="chart-lines">
          <Lines counts={counts} max={max} partial={partial} bucket={bucket} />
        </div>
      ),
    [counts, max, partial, bucket],
  );
  // 最初の画面では動かさない。
  const drawn = useRef(shapes);
  useLayoutEffect(() => {
    if (drawn.current === shapes) return;
    drawn.current = shapes;
    if (lines.current && !isStill()) reveal(lines.current);
  }, [shapes]);
  // 指で触れたときは、1回目で値を表示し、同じ場所の2回目で絞り込む。
  const canNarrow = useRef(true);
  const position = (index: number) => `${((index + 0.5) / counts.length) * 100}%`;

  const indexAt = (event: TargetedPointerEvent<HTMLElement> | TargetedMouseEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(known - 1, Math.floor(((event.clientX - left) / width) * counts.length)));
  };
  // 押した日や月に期間を絞り込む。
  const narrow = (index: number) => {
    if (bucket === 'hour') return;
    const day = dayOf(starts[index] ?? start);
    const { year, month } = civil(day);
    const last = bucket === 'day' ? day : dayFrom(year, month + 1, 1) - 1;
    setFilter({ ...filter, period: periodFromDays(day, last) as Period });
  };
  const onKeyDown = (event: TargetedKeyboardEvent<HTMLElement>) => {
    const move = { ArrowLeft: -1, ArrowRight: 1, Home: -counts.length, End: counts.length }[event.key];
    if (move !== undefined) {
      event.preventDefault();
      setActive(Math.max(0, Math.min(known - 1, (active ?? known) + move)));
    }
    if (event.key === 'Enter' && active !== undefined) narrow(active);
    if (event.key === 'Escape') setActive(undefined);
  };

  const describe = (index: number) =>
    `${bucketLabel(starts[index] ?? start, bucket)} ${formatCount(counts[index] ?? 0)}件${index === partial ? ' (途中)' : ''}`;

  return (
    <div class="chart" style={{ '--axis': axis }}>
      <div class="chart-y" aria-hidden="true">
        {ticks.map((tick) => (
          <span key={tick} style={{ bottom: `${(tick / max) * 100}%` }}>
            {formatCompact(tick)}
          </span>
        ))}
      </div>
      <div
        class="chart-plot"
        role="slider"
        tabIndex={0}
        aria-label={`${label}の推移。最多は${describe(peak)}`}
        aria-valuemin={0}
        aria-valuemax={known - 1}
        aria-valuenow={active ?? known - 1}
        aria-valuetext={describe(active ?? known - 1)}
        data-clickable={bucket !== 'hour' || undefined}
        onPointerDown={(event) => {
          canNarrow.current = event.pointerType === 'mouse' || active === indexAt(event);
          setActive(indexAt(event));
        }}
        onPointerMove={(event) => setActive(indexAt(event))}
        onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(undefined)}
        onBlur={() => setActive(undefined)}
        onKeyDown={onKeyDown}
        onClick={(event) => canNarrow.current && narrow(indexAt(event))}
      >
        {ticks.map((tick) => (
          <hr key={tick} style={{ bottom: `${(tick / max) * 100}%` }} />
        ))}
        {shapes}
        {active !== undefined && (
          <div
            class="chart-cursor"
            style={{ left: position(active), width: `${100 / counts.length}%` }}
            data-side={active > counts.length / 2 ? 'left' : 'right'}
          >
            <div class="tooltip">
              <span>{bucketLabel(starts[active] ?? start, bucket)}</span>
              <strong>
                {formatCount(counts[active] ?? 0)}
                <small>件{active === partial && ' (途中)'}</small>
              </strong>
            </div>
          </div>
        )}
      </div>
      <div class="chart-x" aria-hidden="true">
        {/* 幅が狭いときは、最後のものを残して1つおきに隠す。 */}
        {timeTicks(starts, bucket).map(({ index, label: text }, at, all) => (
          <span
            key={index}
            data-minor={(all.length - at) % 2 === 0 || undefined}
            style={{ '--at': ((index + 0.5) / counts.length).toFixed(4) }}
          >
            {text}
          </span>
        ))}
      </div>
    </div>
  );
};
