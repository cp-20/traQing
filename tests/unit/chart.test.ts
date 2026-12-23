import { describe, expect, test } from 'bun:test';
import { cameraBetween, type Frame, gapBetween, placeIn } from '@/client/lib/camera';
import { axisWidth, bucketLabel, curve, niceTicks, smooth, timeTicks } from '@/client/lib/chart';
import { getActivity, parseYear } from '@/shared/recap';
import { DAY, dayFrom, HOUR, startOfDay } from '@/shared/time';

const daily = (year: number, month: number, day: number, length: number) =>
  Array.from({ length }, (_, index) => startOfDay(dayFrom(year, month, day)) + index * DAY);

describe('目盛り', () => {
  test('切りのよい整数で、最大値を必ず含む', () => {
    for (let max = 1; max < 200_000; max = Math.ceil(max * 1.37)) {
      const ticks = niceTicks(max);
      expect(ticks[0]).toBe(0);
      expect(ticks.every(Number.isInteger)).toBe(true);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(max);
      // 上に大きな余白を作らず、本数も増やしすぎない。
      expect(ticks.at(-2)).toBeLessThan(max);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
    expect(niceTicks(0)).toEqual([0, 1]);
  });

  test('縦の目盛りの幅は、いちばん長い目盛りに合わせる', () => {
    // 桁区切りは数字の半分、「万」は数字の1.7倍として数える。
    expect(axisWidth([3, 8])).toBe(1);
    expect(axisWidth([5200])).toBe(4.5);
    expect(axisWidth([5200, 180_000])).toBe(3.7);
  });

  test('日付は等間隔で、最後の日を必ず出す', () => {
    for (const length of [7, 14, 30, 31, 62]) {
      const ticks = timeTicks(daily(2026, 3, 5, length), 'day');
      expect(ticks.at(-1)?.index).toBe(length - 1);
      expect(ticks.length).toBeLessThanOrEqual(8);
      expect(new Set(ticks.slice(1).map(({ index }, at) => index - (ticks[at]?.index ?? 0))).size).toBeLessThanOrEqual(
        1,
      );
    }
  });

  test('長い期間は、月や年の始まりに目盛りを置く', () => {
    expect(timeTicks(daily(2025, 12, 1, 90), 'day').map(({ label }) => label)).toEqual(['12月', '2026年', '2月']);
    expect(timeTicks(daily(2025, 1, 1, 800), 'day').map(({ label }) => label)).toEqual(['2025', '2026', '2027']);
    const hours = Array.from({ length: 24 }, (_, index) => startOfDay(dayFrom(2026, 5, 1)) + (index + 3) * HOUR);
    expect(timeTicks(hours, 'hour').map(({ label }) => label)).toEqual(['6時', '12時', '18時', '5/2']);
    // 1週間を1時間ごとに描くときは、日の始まりだけにする。
    const week = Array.from({ length: 7 * 24 - 5 }, (_, index) => startOfDay(dayFrom(2026, 5, 1)) + index * HOUR);
    expect(timeTicks(week, 'hour').map(({ index, label }) => [index, label])).toEqual(
      [1, 2, 3, 4, 5, 6, 7].map((day) => [(day - 1) * 24, `5/${day}`]),
    );
  });

  test('指した場所の説明は、刻みに合わせて日本時間で書く', () => {
    const start = startOfDay(dayFrom(2026, 1, 1)) + 3 * HOUR;
    expect(bucketLabel(start, 'hour')).toBe('2026/1/1 (木) 3時台');
    expect(bucketLabel(start, 'day')).toBe('2026/1/1 (木)');
    expect(bucketLabel(start, 'month')).toBe('2026年1月');
  });
});

describe('推移の線', () => {
  test('前後を同じだけ含めてならし、途中の刻みは含めない', () => {
    const counts = [...new Array<number>(7).fill(7), 14, ...new Array<number>(8).fill(7), 100];
    const average = smooth(counts, counts.length - 1, 'day');
    expect(average?.label).toBe('7日平均');
    // 端では、ある分だけでならす。
    expect(average?.values).toEqual([7, 7, 7, 7, 8, 8, 8, 8, 8, 8, 8, 7, 7, 7, 7, 7]);
  });

  test('ならす幅は刻みと長さで決め、点が少ないときはならさない', () => {
    const label = (length: number, bucket: 'hour' | 'day' | 'month', partial: number | null = null) =>
      smooth(new Array<number>(length).fill(1), partial, bucket)?.label;
    expect([label(24, 'hour'), label(48, 'hour'), label(168, 'hour')]).toEqual(['3時間平均', '3時間平均', '1日平均']);
    expect([label(12, 'month'), label(5, 'month')]).toEqual(['3か月平均', undefined]);
    // 月の初めは、日数があっても、投稿がある日はまだ少ない。
    expect([label(31, 'day', 20), label(31, 'day', 3)]).toEqual(['7日平均', undefined]);
  });

  test('曲線は必ず点を通り、点の間で上下に行き過ぎない', () => {
    const points = [5, 5, 80, 80, 20, 0, 0, 60, 61, 3].map((y, index): [number, number] => [index * 10, y]);
    const numbers = [...curve(points, true).matchAll(/([\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)]);
    // 始点のあと、制御点2つと終点が続く。
    points.forEach(([x, y], index) => expect(numbers[index * 3]).toEqual([x, y]));
    for (let index = 1; index < points.length; index++) {
      const ends = [points[index - 1]?.[1] ?? 0, points[index]?.[1] ?? 0];
      for (const [, y = 0] of numbers.slice(index * 3 - 2, index * 3)) {
        expect(y).toBeGreaterThanOrEqual(Math.min(...ends) - 0.01);
        expect(y).toBeLessThanOrEqual(Math.max(...ends) + 0.01);
      }
    }
    expect(curve([], true)).toBe('');
    expect(curve([[3, 4]], true)).toBe('M3.0 4.00h0');
    expect(curve(points.slice(0, 2), false)).toBe('M0.0 5.00L10.0 5.00');
  });
});

describe('期間を変えたときの動き', () => {
  const start = startOfDay(dayFrom(2026, 11, 1));
  const frame = (from: number, days: number, max = 100, rate = 1 / DAY): Frame => ({
    start: start + from * DAY,
    end: start + (from + days) * DAY,
    max,
    rate,
  });

  test('始めと終わりで、前の範囲と次の範囲にちょうど重なる', () => {
    for (const [from, to] of [
      [frame(0, 30), frame(-60, 90, 400)],
      [frame(0, 30), frame(23, 7, 9, 1 / HOUR)],
      [frame(0, 30), frame(30, 30)],
    ] as const) {
      const camera = cameraBetween(from, to);
      const near = (own: Frame, progress: number, expected: number[]) =>
        placeIn(own, camera(progress)).forEach((value, index) => expect(value).toBeCloseTo(expected[index] ?? 0, 6));
      near(from, 0, [1, 1, 0, 0]);
      near(to, 1, [1, 1, 0, 0]);
    }
  });

  test('広げても狭めても、どちらにも入っている範囲は、途中でも見えている', () => {
    for (const [from, to] of [
      [frame(0, 30), frame(-60, 90)],
      [frame(0, 30), frame(23, 7)],
      [frame(0, 30), frame(-300, 400)],
    ] as const) {
      const camera = cameraBetween(from, to);
      for (let progress = 0; progress <= 1; progress += 0.05) {
        const seen = camera(progress);
        expect(seen.start).toBeLessThanOrEqual(Math.max(from.start, to.start) + 1);
        expect(seen.end).toBeGreaterThanOrEqual(Math.min(from.end, to.end) - 1);
      }
    }
  });

  test('同じ件数は、1日ごとでも1時間ごとでも、同じ高さに重なる', () => {
    // 1日240件は、1時間10件。
    const [daily, hourly] = [frame(0, 30, 480), frame(0, 30, 20, 1 / HOUR)];
    expect(placeIn(daily, hourly)[1]).toBeCloseTo(1, 6);
  });

  test('離れた期間へは、間を飛ばして、隣から流れてくる', () => {
    for (const [from, to] of [
      [frame(0, 30), frame(700, 30)],
      [frame(700, 30), frame(0, 30)],
      [frame(500, 7), frame(0, 365)],
    ] as const) {
      const gap = gapBetween(from, to);
      const [left, right] = [from.start + gap, from.end + gap];
      const apart = to.start > from.end ? to.start - right : left - to.end;
      expect(apart / Math.max(from.end - from.start, to.end - to.start)).toBeCloseTo(0.1, 6);
    }
    // 重なっているときや、隣り合っているときは、そのまま動かす。
    expect(gapBetween(frame(0, 30), frame(10, 30))).toBeCloseTo(0, 6);
    expect(gapBetween(frame(0, 30), frame(30, 30))).toBeCloseTo(0, 6);
    expect(gapBetween(frame(30, 30), frame(0, 30))).toBeCloseTo(0, 6);
  });
});

describe('振り返りの日別の集計', () => {
  test('連続日数・投稿した日数・最も多い日を求める', () => {
    const counts = new Array<number>(365).fill(0);
    for (const index of [0, 1, 2, 10, 11, 12, 13, 200]) counts[index] = index === 200 ? 9 : 1;
    const { activeDays, longestStreak, peak, months, days } = getActivity(2026, counts);
    expect([activeDays, longestStreak, peak]).toEqual([8, 4, 200]);
    expect(months).toEqual([7, 0, 0, 0, 0, 0, 9, 0, 0, 0, 0, 0]);
    expect(days[200]).toMatchObject({ month: 7, day: 20, level: 4 });
    expect(days[0]).toMatchObject({ month: 1, day: 1, weekday: 4, week: 0, level: 1 });
  });

  test('うるう年の2月29日と、7月に段を分けた週の位置が正しい', () => {
    const { days } = getActivity(2024, new Array<number>(366).fill(0));
    expect(days[59]).toMatchObject({ month: 2, day: 29 });
    expect(days.find(({ month }) => month === 7)).toMatchObject({ day: 1, week: 0 });
    for (const [index, day] of days.entries()) {
      const next = days[index + 1];
      if (next && next.month !== 7) expect(next.week - day.week).toBe(next.weekday === 0 ? 1 : 0);
    }
  });

  test('年は4桁だけを受け付ける', () => {
    expect(['2026', '0999', '20260', 'abcd', '', undefined].map(parseYear)).toEqual([
      2026,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});
