export const parseYear = (value?: string) => (value && /^[1-9]\d{3}$/.test(value) ? Number(value) : null);
export const yearInJapan = (now = new Date()) => new Date(now.getTime() + 9 * 3600000).getUTCFullYear();

const numberFormat = new Intl.NumberFormat('ja-JP');
export const formatCount = (value: number) => numberFormat.format(value);

const percent = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 1 });
const smallPercent = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumSignificantDigits: 1 });
export const formatYearChange = (current: number, previous: number) => {
  if (!previous) return '前年実績なし';
  const rate = (current - previous) / previous;
  if (!rate) return '前年比 0%';
  const value = (Math.abs(rate) < 0.001 ? smallPercent : percent).format(Math.abs(rate));
  return `前年比 ${rate > 0 ? '+' : '−'}${value}`;
};

// APIの日別配列の先頭は日本時間の1月1日。端末のタイムゾーンや夏時間に影響されないよう暦の計算はUTCで行う。
export const getActivity = (year: number, counts: number[]) => {
  let activeDays = 0;
  let streak = 0;
  let longestStreak = 0;
  let peak = 0;
  const maximum = Math.max(...counts);
  let start = 0;
  const months = Array<number>(12).fill(0);
  const days = counts.map((count, index) => {
    const date = new Date(Date.UTC(year, 0, index + 1));
    const month = date.getUTCMonth();
    const day = date.getUTCDate();
    const weekday = date.getUTCDay();
    if ((month === 0 || month === 6) && day === 1) start = index - weekday;
    months[month] += count;
    if (count > counts[peak]) peak = index;
    if (count > 0) activeDays++;
    streak = count > 0 ? streak + 1 : 0;
    longestStreak = Math.max(longestStreak, streak);
    return {
      index,
      month,
      day,
      weekday,
      week: Math.floor((index - start) / 7),
      label: `${month + 1}月${day}日`,
      count,
      level: count === 0 ? 0 : Math.max(1, Math.round((count / maximum) * 4)),
    };
  });
  return { months, days, activeDays, longestStreak, peak };
};

export type Activity = ReturnType<typeof getActivity>;
