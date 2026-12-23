import { describe, expect, test } from 'bun:test';
import { axisWidth, bucketLabel, movingAverage, niceTicks, timeTicks } from '@/client/lib/chart';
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
  });

  test('棒の説明は、刻みに合わせて日本時間で書く', () => {
    const start = startOfDay(dayFrom(2026, 1, 1)) + 3 * HOUR;
    expect(bucketLabel(start, 'hour')).toBe('2026/1/1 (木) 3時台');
    expect(bucketLabel(start, 'day')).toBe('2026/1/1 (木)');
    expect(bucketLabel(start, 'month')).toBe('2026年1月');
  });
});

test('移動平均は7日分そろってから出し、途中の日を含めない', () => {
  const average = movingAverage([7, 7, 7, 7, 7, 7, 7, 14, 100], 8);
  expect(average).toEqual([null, null, null, null, null, null, 7, 8, null]);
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
