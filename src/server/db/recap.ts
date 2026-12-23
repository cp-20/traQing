import { dayFrom, isoDay, startOfDay } from '@/shared/time';
import { type Fragment, sql } from './client';
import { kinds } from './rollup';
import type { Counts } from './stats';

const yearSpan = (year: number) => ({
  from: new Date(startOfDay(dayFrom(year, 1, 1))),
  to: new Date(startOfDay(dayFrom(year + 1, 1, 1))),
});

// 振り返りは本人の1年の記録なので、Botからの反応なども含めてすべて数える。
export const yearActivity = async (userId: string, year: number) => {
  const { from, to } = yearSpan(year);
  const [posts, given, received]: [[number | null, number | null, number][], [number, number][], [number, number][]] =
    await Promise.all([
      sql`SELECT extract(doy FROM created_at + interval '9 hours')::int, extract(hour FROM created_at + interval '9 hours')::int, count(*)::int
        FROM messages WHERE user_id = ${userId} AND created_at >= ${from} AND created_at < ${to}
        GROUP BY GROUPING SETS ((1), (2))`.values(),
      sql`SELECT extract(month FROM month)::int, sum(count)::int FROM stats_monthly
        WHERE key = ${userId} AND kind = ${kinds.giver}::int AND month >= ${isoDay(dayFrom(year, 1, 1))} AND month < ${isoDay(dayFrom(year + 1, 1, 1))}
        GROUP BY 1`.values(),
      sql`SELECT extract(month FROM month)::int, sum(count)::int FROM stats_monthly
        WHERE key = ${userId} AND kind = ${kinds.receiver}::int AND month >= ${isoDay(dayFrom(year, 1, 1))} AND month < ${isoDay(dayFrom(year + 1, 1, 1))}
        GROUP BY 1`.values(),
    ]);
  const days = new Array<number>(dayFrom(year + 1, 1, 1) - dayFrom(year, 1, 1)).fill(0);
  const hours = new Array<number>(24).fill(0);
  for (const [day, hour, count] of posts) {
    if (day !== null) days[day - 1] = count;
    else if (hour !== null) hours[hour] = count;
  }
  const months = (rows: [number, number][]) => {
    const result = new Array<number>(12).fill(0);
    for (const [month, count] of rows) result[month - 1] = count;
    return result;
  };
  return { days, hours, givenMonths: months(given), receivedMonths: months(received) };
};

export type YearTotals = Record<'posts' | 'chars' | 'given' | 'received', Counts>;

// スタンプごとの、1人あたりの平均件数。
// count(DISTINCT) は1年分 (約250万件) を並べ替えるので、先に人ごとに数えて、メモリーの中だけで済ませる。
const meansBy = (person: Fragment, year: number) =>
  sql.begin(async (tx) => {
    const { from, to } = yearSpan(year);
    await tx`SET LOCAL work_mem = '64MB'`;
    const rows: [string, number][] = await tx`
      SELECT stamp, (sum(count) / count(*))::float8 FROM (
        SELECT stamp_id AS stamp, ${person} AS person, count(*) AS count
        FROM message_stamps WHERE created_at >= ${from} AND created_at < ${to} GROUP BY 1, 2
      ) AS people GROUP BY 1`.values();
    return new Map(rows);
  });

export const stampMeans = async (year: number) => {
  const [given, received] = await Promise.all([meansBy(sql`user_id`, year), meansBy(sql`message_user_id`, year)]);
  return { given, received };
};
