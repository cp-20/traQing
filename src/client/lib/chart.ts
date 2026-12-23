import { formatCompact } from '@/shared/format';
import type { Bucket } from '@/shared/period';
import { civil, dayOf, formatShortDay, hourOf, weekdayOf, weekdays } from '@/shared/time';

// 0から最大値までを、切りのよい数で3〜5本に分ける。
export const niceTicks = (max: number): number[] => {
  if (max <= 0) return [0, 1];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((unit) => unit >= rough) ?? rough);
  const whole = Number.isInteger(step) ? step : Math.ceil(step);
  const ticks: number[] = [];
  for (let value = 0; value < max + whole; value += whole) ticks.push(value);
  return ticks;
};

// 縦の目盛りに要る幅。数字1つ分 (ch) を1とする。
export const axisWidth = (counts: number[]) =>
  Math.max(
    ...niceTicks(Math.max(...counts)).map((tick) =>
      [...formatCompact(tick)].reduce(
        (width, letter) => width + (/[,.]/.test(letter) ? 0.5 : letter > '~' ? 1.7 : 1),
        0,
      ),
    ),
  );

export type Tick = { index: number; label: string };

export const timeTicks = (starts: number[], bucket: Bucket): Tick[] => {
  const days = starts.map(dayOf);
  if (bucket === 'hour') {
    return starts.flatMap((start, index) => {
      const hour = hourOf(start);
      return hour % 6 === 0 ? [{ index, label: hour === 0 ? formatShortDay(dayOf(start)) : `${hour}時` }] : [];
    });
  }
  if (bucket === 'month' || days.length > 400) {
    return days.flatMap((day, index) => {
      const { year, month, day: date } = civil(day);
      return month === 1 && (bucket === 'month' || date === 1) ? [{ index, label: String(year) }] : [];
    });
  }
  if (days.length > 62) {
    return days.flatMap((day, index) => {
      const { year, month, day: date } = civil(day);
      return date === 1 ? [{ index, label: month === 1 ? `${year}年` : `${month}月` }] : [];
    });
  }
  // 端の日付が切れないよう、最後の日から等間隔にさかのぼる。
  const step = Math.ceil(days.length / 7);
  return days.flatMap((day, index) =>
    (days.length - 1 - index) % step === 0 ? [{ index, label: formatShortDay(day) }] : [],
  );
};

export const bucketLabel = (start: number, bucket: Bucket): string => {
  const day = dayOf(start);
  const { year, month } = civil(day);
  if (bucket === 'month') return `${year}年${month}月`;
  const date = `${year}/${formatShortDay(day)} (${weekdays[weekdayOf(day)]})`;
  return bucket === 'hour' ? `${date} ${hourOf(start)}時台` : date;
};

// 曜日による上下をならした、直近7日間の平均。まだ途中の日は含めない。
export const movingAverage = (counts: number[], partial: number | null, size = 7): (number | null)[] => {
  let sum = 0;
  return counts.map((count, index) => {
    if (partial !== null && index >= partial) return null;
    sum += count - (counts[index - size] ?? 0);
    return index >= size - 1 ? sum / size : null;
  });
};
