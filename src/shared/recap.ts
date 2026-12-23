import { civil, dayFrom, weekdayOf } from './time';
import type { PostsView, RankingRow } from './types';

export type RecapTotals = { posts: number; chars: number; given: number; received: number };

export type RecapView = {
  year: number;
  current: RecapTotals;
  previous: RecapTotals;
  days: number[];
  hours: number[];
  givenMonths: number[];
  receivedMonths: number[];
  channels: RankingRow[];
  channelCount: number;
  stampChannels: RankingRow[];
  givenStamps: RankingRow[];
  givenStampCount: number;
  receivedStamps: RankingRow[];
  receivedStampCount: number;
  highlights: PostsView;
};

export type RatioRow = RankingRow & { ratio: number };
export type RecapComparison = {
  ranks: Record<keyof RecapTotals, number | null>;
  givenStamps: RatioRow[];
  receivedStamps: RatioRow[];
};

export type RecapDay = {
  index: number;
  month: number;
  day: number;
  weekday: number;
  week: number;
  count: number;
  level: number;
};

export const parseYear = (value?: string) => (value && /^[1-9]\d{3}$/.test(value) ? Number(value) : undefined);

// 日別の件数から、月ごとの合計・連続日数・カレンダーの配置を求める。先頭は日本時間の1月1日。
export const getActivity = (year: number, counts: number[]) => {
  const first = dayFrom(year, 1, 1);
  const months = new Array<number>(12).fill(0);
  const maximum = Math.max(...counts);
  let activeDays = 0;
  let streak = 0;
  let longestStreak = 0;
  let peak = 0;
  let start = 0;
  const days = counts.map((count, index): RecapDay => {
    const { month, day } = civil(first + index);
    const weekday = weekdayOf(first + index);
    // カレンダーは1月と7月で段を分ける。
    if ((month === 1 || month === 7) && day === 1) start = index - weekday;
    months[month - 1] = (months[month - 1] ?? 0) + count;
    if (count > (counts[peak] ?? 0)) peak = index;
    if (count > 0) activeDays++;
    streak = count > 0 ? streak + 1 : 0;
    longestStreak = Math.max(longestStreak, streak);
    return {
      index,
      month,
      day,
      weekday,
      week: Math.floor((index - start) / 7),
      count,
      // 1日だけ多い日があっても、ほかの日の差が残るよう、平方根で段階に分ける。
      level: count === 0 ? 0 : Math.max(1, Math.round(Math.sqrt(count / maximum) * 4)),
    };
  });
  return { months, days, activeDays, longestStreak, peak };
};
