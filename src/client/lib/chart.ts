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
  if (bucket === 'hour' && days.length > 48) {
    return starts.flatMap((start, index) =>
      hourOf(start) === 0 ? [{ index, label: formatShortDay(dayOf(start)) }] : [],
    );
  }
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

// 細かな上下をならす幅と、その呼び方。日ごとは曜日、1時間ごとは昼と夜の差をならす。
const windows: Record<Bucket, { size: number; label: string }[]> = {
  hour: [
    { size: 25, label: '1日平均' },
    { size: 3, label: '3時間平均' },
  ],
  day: [{ size: 7, label: '7日平均' }],
  month: [{ size: 3, label: '3か月平均' }],
};

// 点が少なくて、ならすと平らになるだけのときは、ならさない。
type Smooth = { label: string; values: number[] };

// 前後を同じだけ含めた平均。端では、ある分だけでならす。まだ途中の刻みは含めない。
export const smooth = (counts: number[], partial: number | null, bucket: Bucket): Smooth | undefined => {
  const known = partial ?? counts.length;
  const chosen = windows[bucket].find(({ size }) => known >= size * 2);
  if (!chosen) return undefined;
  const half = (chosen.size - 1) / 2;
  const sums = [0];
  for (const count of counts) sums.push((sums.at(-1) ?? 0) + count);
  const values = counts.slice(0, known).map((_, index) => {
    const [from, to] = [Math.max(0, index - half), Math.min(known, index + half + 1)];
    return ((sums[to] ?? 0) - (sums[from] ?? 0)) / (to - from);
  });
  return { label: chosen.label, values };
};

// 点をつなぐ線。roundなら、点の間で上下に行き過ぎない曲線 (Fritsch–Carlson) にする。
export const curve = (points: [x: number, y: number][], round: boolean): string => {
  const at = ([x, y]: [number, number]) => `${x.toFixed(1)} ${y.toFixed(2)}`;
  const [first] = points;
  if (!first) return '';
  // 1点だけでも、端の丸い線なら点が見える。
  if (points.length === 1) return `M${at(first)}h0`;
  if (!round) return `M${points.map(at).join('L')}`;
  const slope = (index: number) => {
    const [from, to] = [points[index], points[index + 1]];
    return from && to ? (to[1] - from[1]) / (to[0] - from[0]) : undefined;
  };
  const tangents = points.map((_, index) => {
    const [before, after] = [slope(index - 1), slope(index)];
    if (before === undefined || after === undefined) return before ?? after ?? 0;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return points.reduce((path, point, index) => {
    const from = points[index - 1];
    if (!from) return `M${at(point)}`;
    const third = (point[0] - from[0]) / 3;
    const [out, into] = [tangents[index - 1] ?? 0, tangents[index] ?? 0];
    return `${path}C${at([from[0] + third, from[1] + out * third])} ${at([point[0] - third, point[1] - into * third])} ${at(point)}`;
  }, '');
};
