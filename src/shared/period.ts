import { civil, DAY, dayFrom, dayOf, formatDay, formatShortDay, HOUR, isoDay, parseIsoDay, startOfDay } from './time';

// 期間はURLにそのまま書ける短い文字列で表す。
//   24h / 7d / 30d / 90d / 365d / all / 2026 / 2026-12 / 2026-12-01 / 2026-12-01..2026-12-15
export type Period = string & { readonly __period: unique symbol };

export const defaultPeriod = '30d' as Period;
// 選べる最初の年。traQの投稿は2015年4月から残っている。「全期間」の集計は、これではなく実際のデータの始まりを使う。
export const firstYear = 2015;

const rolling = new Map([
  ['7d', { days: 7, label: '過去7日間' }],
  ['30d', { days: 30, label: '過去30日間' }],
  ['90d', { days: 90, label: '過去90日間' }],
  ['365d', { days: 365, label: '過去1年間' }],
]);

export const presets = ['24h', '7d', '30d', '90d', '365d', 'all'] as Period[];

type Days = { first: number; last: number };

// データがある範囲。sinceは最初の投稿があった月の始まり、syncedAtは揃っている最後の時刻。
export type DataSpan = { since: number; syncedAt: number };

// 暦で決まる期間の、最初の日と最後の日。
const calendarDays = (value: string): Days | undefined => {
  if (/^\d{4}$/.test(value)) {
    const year = Number(value);
    return { first: dayFrom(year, 1, 1), last: dayFrom(year + 1, 1, 1) - 1 };
  }
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    const [year, month] = value.split('-').map(Number) as [number, number];
    return { first: dayFrom(year, month, 1), last: dayFrom(year, month + 1, 1) - 1 };
  }
  const [from, to = from, rest] = value.split('..');
  const first = parseIsoDay(from ?? '');
  const last = parseIsoDay(to ?? '');
  if (first === undefined || last === undefined || rest !== undefined || last < first) return undefined;
  return { first, last };
};

const inService = (days: Days) => civil(days.first).year >= firstYear && civil(days.last).year < 2100;

export const parsePeriod = (value: string | null | undefined): Period | undefined => {
  if (!value) return undefined;
  if (value === '24h' || value === 'all' || rolling.has(value)) return value as Period;
  const days = calendarDays(value);
  if (!days || !inService(days)) return undefined;
  return periodFromDays(days.first, days.last);
};

// 同じ範囲を別の書き方で表さないよう、1年・1か月・1日ちょうどの範囲は短い形にそろえる。
export const periodFromDays = (first: number, last: number): Period => {
  const { year, month, day } = civil(first);
  if (first === last) return isoDay(first) as Period;
  if (day === 1 && month === 1 && last === dayFrom(year + 1, 1, 1) - 1) return String(year) as Period;
  if (day === 1 && last === dayFrom(year, month + 1, 1) - 1) return isoDay(first).slice(0, 7) as Period;
  return `${isoDay(first)}..${isoDay(last)}` as Period;
};

export type Bucket = 'hour' | 'day' | 'month';

export type Range = {
  // 半開区間 [start, end)。allのstartはサービス開始年の年初。
  start: number;
  end: number;
  bucket: Bucket;
  // 前の期間のうち、同じだけ時間がたった範囲。比べる相手がなければnull。
  previous: { start: number; end: number } | null;
  // まだ終わっていない期間か。
  ongoing: boolean;
};

const bucketFor = (days: number): Bucket => (days <= 2 ? 'hour' : days <= 800 ? 'day' : 'month');

// 「今」には壁時計ではなく最後の同期時刻を渡す。同じデータに対する範囲がいつ計算しても同じになり、キャッシュが効く。
export const resolvePeriod = (period: Period, { syncedAt: now, since }: DataSpan): Range => {
  if (period === '24h') {
    const end = (Math.floor(now / HOUR) + 1) * HOUR;
    const start = end - DAY;
    return { start, end, bucket: 'hour', previous: { start: start - DAY, end: now - DAY }, ongoing: true };
  }
  const today = dayOf(now);
  if (period === 'all') {
    return {
      start: since,
      end: startOfDay(today + 1),
      bucket: 'month',
      previous: null,
      ongoing: true,
    };
  }
  const days = periodDays(period, today);
  const start = startOfDay(days.first);
  const end = startOfDay(days.last + 1);
  const before = previousDays(period, days);
  const previousStart = startOfDay(before.first);
  // 途中の期間は、前の期間のうち同じだけ時間がたったところまでと比べる。
  const previousEnd = Math.min(startOfDay(before.last + 1), now < end ? previousStart + now - start : Infinity);
  return {
    start,
    end,
    bucket: bucketFor(days.last - days.first + 1),
    previous: previousEnd > previousStart ? { start: previousStart, end: previousEnd } : null,
    ongoing: end > now,
  };
};

// allと24h以外の期間の日の範囲。
export const periodDays = (period: Period, today: number): Days => {
  const preset = rolling.get(period);
  if (preset) return { first: today - preset.days + 1, last: today };
  if (period === 'all') return { first: dayFrom(firstYear, 1, 1), last: today };
  if (period === '24h') return { first: today - 1, last: today };
  return calendarDays(period) ?? periodDays(defaultPeriod, today);
};

const previousDays = (period: Period, { first, last }: Days): Days => {
  const { year, month } = civil(first);
  if (/^\d{4}$/.test(period)) return { first: dayFrom(year - 1, 1, 1), last: first - 1 };
  if (/^\d{4}-\d{2}$/.test(period)) return { first: dayFrom(year, month - 1, 1), last: first - 1 };
  const length = last - first + 1;
  return { first: first - length, last: first - 1 };
};

const nextDays = (period: Period, { first, last }: Days): Days => {
  const { year, month } = civil(first);
  if (/^\d{4}$/.test(period)) return { first: last + 1, last: dayFrom(year + 2, 1, 1) - 1 };
  if (/^\d{4}-\d{2}$/.test(period)) return { first: last + 1, last: dayFrom(year, month + 2, 1) - 1 };
  const length = last - first + 1;
  return { first: last + 1, last: last + length };
};

// 前後の期間。最新の期間まで進んだら「過去N日間」に戻す。移動できないときはundefined。
export const shiftPeriod = (period: Period, direction: -1 | 1, now: number): Period | undefined => {
  if (period === 'all') return undefined;
  const today = dayOf(now);
  if (period === '24h') return direction === -1 ? (isoDay(today - 1) as Period) : undefined;
  const days = periodDays(period, today);
  if (direction === 1 && days.last >= today) return undefined;
  const moved = direction === -1 ? previousDays(period, days) : nextDays(period, days);
  if (!inService(moved)) return undefined;
  if (direction === 1 && moved.last >= today && moved.last - moved.first === days.last - days.first) {
    const length = days.last - days.first + 1;
    const preset = [...rolling].find(([, value]) => value.days === length);
    if (preset && !/^\d{4}(-\d{2})?$/.test(period)) return preset[0] as Period;
  }
  return periodFromDays(moved.first, moved.last);
};

export const periodLabel = (period: Period): string => {
  if (period === '24h') return '過去24時間';
  if (period === 'all') return '全期間';
  const preset = rolling.get(period);
  if (preset) return preset.label;
  if (/^\d{4}$/.test(period)) return `${period}年`;
  const { first, last } = periodDays(period, 0);
  const { year, month } = civil(first);
  if (/^\d{4}-\d{2}$/.test(period)) return `${year}年${month}月`;
  if (first === last) return formatDay(first);
  const end = civil(last);
  return end.year === year
    ? `${year}年${formatShortDay(first)}〜${formatShortDay(last)}`
    : `${year}/${formatShortDay(first)}〜${end.year}/${formatShortDay(last)}`;
};

// 比べる相手になる、前の期間があるか。
export const hasPrevious = (period: Period) => period !== 'all';

// 範囲をbucketの刻みで分けたときの、各区間の開始時刻。
export const bucketStarts = ({ start, end, bucket }: Pick<Range, 'start' | 'end' | 'bucket'>): number[] => {
  const starts: number[] = [];
  if (bucket === 'month') {
    let { year, month } = civil(dayOf(start));
    while (startOfDay(dayFrom(year, month, 1)) < end) {
      starts.push(startOfDay(dayFrom(year, month, 1)));
      [year, month] = month === 12 ? [year + 1, 1] : [year, month + 1];
    }
    return starts;
  }
  const step = bucket === 'hour' ? HOUR : DAY;
  for (let time = start; time < end; time += step) starts.push(time);
  return starts;
};
