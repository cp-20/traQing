import type { TargetedKeyboardEvent, TargetedMouseEvent, TargetedPointerEvent } from 'preact';
import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatCompact, formatCount } from '@/shared/format';
import { type Bucket, bucketStarts, type Period, periodFromDays } from '@/shared/period';
import { civil, DAY, dayFrom, dayOf, HOUR } from '@/shared/time';
import { useApp } from '../lib/app-context';
import { type Frame, gapBetween, placeIn } from '../lib/camera';
import { bucketLabel, niceTicks, smooth, timeTicks } from '../lib/chart';
import { easeOut, isStill } from '../lib/motion';
import { TimeLines } from './time-lines';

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

const lengths: Record<Bucket, number> = { hour: HOUR, day: DAY, month: 30 * DAY };

// 縦と横の目盛りも、線と一緒に、前の範囲で見えていた場所から動かす。
const slideFrom = (root: HTMLElement, before: Frame, now: Frame) => {
  const near = (value: number) => Math.max(-0.05, Math.min(1.05, value));
  const [scaleX, scaleY, x, y] = placeIn(now, {
    ...before,
    start: before.start + gapBetween(before, now),
    end: before.end + gapBetween(before, now),
  });
  const { width, height } = root.getBoundingClientRect();
  for (const item of root.parentElement?.querySelectorAll<HTMLElement>('[data-tick]') ?? []) {
    const [axis, at] = [item.dataset.tick, Number(item.dataset.place)];
    const from = axis === 'x' ? near(at * scaleX + x) : near((1 - at) * scaleY + y);
    const offset = axis === 'x' ? `${(from - at) * width}px 0` : `0 ${(from - 1 + at) * height}px`;
    item.animate([{ translate: offset, opacity: 0 }, { translate: '0 0' }], { duration: 500, easing: easeOut });
  }
};

// 幅を測らず割合だけで描くので、サーバーで描いた形が画面の幅によらずそのまま使える。
export const TimeChart = ({ start, end, bucket, partial, counts, label, axis }: Props) => {
  const { filter, setFilter } = useApp();
  const [active, setActive] = useState<number>();
  const starts = bucketStarts({ start, end, bucket });
  const ticks = niceTicks(Math.max(...counts));
  const max = ticks.at(-1) ?? 1;
  const known = partial === null ? counts.length : partial + 1;
  const peak = counts.indexOf(Math.max(...counts));
  const plot = useRef<HTMLDivElement>(null);
  const frame = useMemo(() => ({ start, end, max, rate: 1 / lengths[bucket] }), [start, end, max, bucket]);
  const average = useMemo(() => smooth(counts, partial, bucket), [counts, partial, bucket]);
  // 値を読むために動かすたびに、線まで描き直さない。
  const lines = useMemo(
    () => <TimeLines frame={frame} bucket={bucket} counts={counts} partial={partial} />,
    [frame, bucket, counts, partial],
  );
  // 最初の画面では動かさない。
  const shown = useRef(frame);
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = frame;
    if (before !== frame && plot.current && !isStill()) slideFrom(plot.current, before, frame);
  }, [frame]);
  // 指で触れたときは、1回目で値を表示し、同じ場所の2回目で絞り込む。
  const canNarrow = useRef(true);
  const position = (index: number) => `${((index + 0.5) / counts.length) * 100}%`;

  const indexAt = (event: TargetedPointerEvent<HTMLElement> | TargetedMouseEvent<HTMLElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(known - 1, Math.floor(((event.clientX - left) / width) * counts.length)));
  };
  // 押した日や月に期間を絞り込む。1日か2日を見ているときは、これより狭くできない。
  const narrows = bucket !== 'hour' || counts.length > 48;
  const narrow = (index: number) => {
    if (!narrows) return;
    const day = dayOf(starts[index] ?? start);
    const { year, month } = civil(day);
    const last = bucket === 'month' ? dayFrom(year, month + 1, 1) - 1 : day;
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
          <span key={tick} data-tick="y" data-place={tick / max} style={{ bottom: `${(tick / max) * 100}%` }}>
            {formatCompact(tick)}
          </span>
        ))}
      </div>
      <div
        ref={plot}
        class="chart-plot"
        role="slider"
        tabIndex={0}
        aria-label={`${label}の推移。最多は${describe(peak)}`}
        aria-valuemin={0}
        aria-valuemax={known - 1}
        aria-valuenow={active ?? known - 1}
        aria-valuetext={describe(active ?? known - 1)}
        data-clickable={narrows || undefined}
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
          <hr key={tick} data-tick="y" data-place={tick / max} style={{ bottom: `${(tick / max) * 100}%` }} />
        ))}
        {lines}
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
              {average && active < average.values.length && (
                <span>
                  {average.label} {formatCount(Math.round(average.values[active] ?? 0))}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
      <div class="chart-x" aria-hidden="true">
        {/* 幅が狭いときは、最後のものを残して1つおきに隠す。 */}
        {timeTicks(starts, bucket).map(({ index, label: text }, at, all) => (
          <span
            key={index}
            data-tick="x"
            data-place={((index + 0.5) / counts.length).toFixed(4)}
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
