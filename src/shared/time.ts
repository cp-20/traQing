// 集計はすべて日本時間で区切る。端末やサーバーのタイムゾーンに左右されないよう、日本時間の暦を「1970-01-01からの日数」で扱う。
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
const OFFSET = 9 * HOUR;

export const dayOf = (time: number) => Math.floor((time + OFFSET) / DAY);
export const startOfDay = (day: number) => day * DAY - OFFSET;
export const hourOf = (time: number) => Math.floor((time + OFFSET) / HOUR) % 24;

const pad = (value: number) => String(value).padStart(2, '0');

export type Civil = { year: number; month: number; day: number };

export const civil = (day: number): Civil => {
  const date = new Date(day * DAY);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};

// 月は1始まり。範囲外の月と日は繰り上がる。
export const dayFrom = (year: number, month: number, day: number) => Math.round(Date.UTC(year, month - 1, day) / DAY);

export const isoDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

export const parseIsoDay = (value: string): number | undefined => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) return undefined;
  return time / DAY;
};

export const weekdayOf = (day: number) => (day + 4) % 7;
export const weekdays = ['日', '月', '火', '水', '木', '金', '土'] as const;

export const formatDay = (day: number) => {
  const { year, month, day: date } = civil(day);
  return `${year}年${month}月${date}日`;
};

export const formatShortDay = (day: number) => {
  const { month, day: date } = civil(day);
  return `${month}/${date}`;
};

export const formatDateTime = (time: number) => {
  const { year, month, day } = civil(dayOf(time));
  return `${year}/${pad(month)}/${pad(day)} ${formatClock(time)}`;
};

export const formatClock = (time: number) => {
  const local = new Date(time + OFFSET);
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
};
