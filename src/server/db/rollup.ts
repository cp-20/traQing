import type { DataSpan } from '@/shared/period';
import { civil, dayFrom, dayOf, isoDay, startOfDay } from '@/shared/time';
import type { Executor } from './client';
import { sql } from './client';

export const kinds = { poster: 1, channel: 2, giver: 3, receiver: 4, stampChannel: 5, stamp: 6 } as const;
export type Kind = keyof typeof kinds;

// 1か月ごとに保存する、リアクションが多い投稿の件数。これより下の順位は表示しない。
export const topPostLimit = 100;

// 月は、その月の1日を表す日数で扱う。
export const monthOf = (time: number) => {
  const { year, month } = civil(dayOf(time));
  return dayFrom(year, month, 1);
};
export const nextMonth = (first: number) => {
  const { year, month } = civil(first);
  return dayFrom(year, month + 1, 1);
};

// 連続する月の集計を、生テーブルから作り直す。
const rebuildSpan = async (tx: Executor, first: number, last: number) => {
  const from = new Date(startOfDay(first));
  const to = new Date(startOfDay(nextMonth(last)));
  const months = tx`month >= ${isoDay(first)} AND month <= ${isoDay(last)}`;
  const month = tx`date_trunc('month', created_at + interval '9 hours')::date`;
  // 主キーの先頭がkindなので、kindも指定しないと全件を調べてしまう。
  await tx`DELETE FROM stats_monthly WHERE kind IN (1, 2, 3, 4, 5, 6) AND ${months}`;
  await tx`DELETE FROM stats_top_posts WHERE ${months}`;
  await tx`DELETE FROM stats_hourly WHERE hour >= ${from} AND hour < ${to}`;
  await tx`
    INSERT INTO stats_monthly (kind, month, key, is_bot, count, chars)
    SELECT CASE WHEN grouping(user_id) = 0 THEN ${kinds.poster}::int ELSE ${kinds.channel}::int END,
           month, coalesce(user_id, channel_id), is_bot, count(*), sum(chars)
    FROM (SELECT ${month} AS month, user_id, channel_id, is_bot, length(content) AS chars FROM messages
          WHERE created_at >= ${from} AND created_at < ${to}) AS posts
    GROUP BY GROUPING SETS ((month, user_id, is_bot), (month, channel_id, is_bot))`;
  await tx`
    INSERT INTO stats_monthly (kind, month, key, is_bot, count, chars)
    SELECT CASE WHEN grouping(user_id) = 0 THEN ${kinds.giver}::int
                WHEN grouping(message_user_id) = 0 THEN ${kinds.receiver}::int
                WHEN grouping(channel_id) = 0 THEN ${kinds.stampChannel}::int
                ELSE ${kinds.stamp}::int END,
           month, coalesce(user_id, message_user_id, channel_id, stamp_id), bot, count(*), 0
    FROM (SELECT ${month} AS month, user_id, message_user_id, channel_id, stamp_id, is_bot OR is_bot_message AS bot
          FROM message_stamps WHERE created_at >= ${from} AND created_at < ${to}) AS stamps
    GROUP BY GROUPING SETS ((month, user_id, bot), (month, message_user_id, bot), (month, channel_id, bot), (month, stamp_id, bot))`;
  await tx`
    INSERT INTO stats_hourly (hour, is_bot, messages, chars, stamps)
    SELECT hour, bot, sum(messages), sum(chars), sum(stamps) FROM (
      SELECT date_trunc('hour', created_at) AS hour, is_bot AS bot,
             count(*) AS messages, sum(length(content)) AS chars, 0 AS stamps
      FROM messages WHERE created_at >= ${from} AND created_at < ${to} GROUP BY 1, 2
      UNION ALL
      SELECT date_trunc('hour', created_at), is_bot OR is_bot_message, 0, 0, count(*)
      FROM message_stamps WHERE created_at >= ${from} AND created_at < ${to} GROUP BY 1, 2
    ) AS parts GROUP BY 1, 2`;
  // スタンプは投稿より後にしかつかないので、下限だけでも絞れる。
  await tx`
    WITH counts AS (
      SELECT ${tx`date_trunc('month', m.created_at + interval '9 hours')::date`} AS month, m.id, count(*)::int AS with_bots,
             (count(*) FILTER (WHERE NOT m.is_bot AND NOT s.is_bot_message))::int AS without_bots
      FROM messages m JOIN message_stamps s ON s.message_id = m.id
      WHERE m.created_at >= ${from} AND m.created_at < ${to} AND s.created_at >= ${from}
      GROUP BY m.id
    ), ranked AS (
      SELECT month, bots, id, count, row_number() OVER (PARTITION BY month, bots ORDER BY count DESC, id) AS rank
      FROM counts CROSS JOIN LATERAL (VALUES (true, with_bots), (false, without_bots)) AS v (bots, count)
      WHERE count > 0
    )
    INSERT INTO stats_top_posts (month, with_bots, message_id, count)
    SELECT month, bots, id, count FROM ranked WHERE rank <= ${topPostLimit}`;
};

// 1つのトランザクションで作り直す月数の上限。全期間を一度に作り直すと、並べ替えがメモリーに収まらない。
const spanMonths = 12;

// 指定した月の集計を作り直す。加算ではなく作り直すので、何度流しても、途中で止まっても結果は同じになる。
export const rebuildMonths = async (months: Iterable<number>, log?: (message: string) => void) => {
  const sorted = [...new Set(months)].sort((a, b) => a - b);
  const spans: [number, ...number[]][] = [];
  for (const month of sorted) {
    const span = spans.at(-1);
    if (span && span.length < spanMonths && nextMonth(span.at(-1)!) === month) span.push(month);
    else spans.push([month]);
  }
  let done = 0;
  for (const span of spans) {
    await sql.begin((tx) => rebuildSpan(tx, span[0], span.at(-1)!));
    done += span.length;
    if (sorted.length > spanMonths) log?.(`集計を作り直しています (${done}/${sorted.length}か月)`);
  }
};

export const allMonths = async (): Promise<number[]> => {
  const [row] = await sql`
    SELECT least((SELECT min(created_at) FROM messages), (SELECT min(created_at) FROM message_stamps)) AS first,
           greatest((SELECT max(created_at) FROM messages), (SELECT max(created_at) FROM message_stamps)) AS last`;
  if (!row.first) return [];
  const months: number[] = [];
  for (let month = monthOf(+row.first); month <= monthOf(+row.last); month = nextMonth(month)) months.push(month);
  return months;
};

// syncedAtは、期間の「今」に使う。
export type DataState = DataSpan & {
  // 集計が変わるたびに変わる文字列。キャッシュの鍵に使う。
  version: string;
};

export const stateChannel = 'traqing_state';

export const readState = async (): Promise<DataState | undefined> => {
  const [rows, [first]]: [{ key: string; value: string }[], { hour: Date | null }[]] = await Promise.all([
    sql`SELECT key, value FROM app_state WHERE key IN ('version', 'synced_at')`,
    sql`SELECT min(hour) AS hour FROM stats_hourly`,
  ]);
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const version = values.get('version');
  const syncedAt = values.get('synced_at');
  if (!version || !syncedAt) return undefined;
  const since = startOfDay(monthOf(first?.hour?.getTime() ?? Number(syncedAt)));
  return { version, since, syncedAt: Number(syncedAt) };
};

export const putState = (tx: Executor, key: string, value: string) => tx`
  INSERT INTO app_state (key, value) VALUES (${key}, ${value})
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()`;

export const publishState = async (syncedAt: number) => {
  await sql.begin(async (tx) => {
    await putState(tx, 'version', Bun.randomUUIDv7().replaceAll('-', '').slice(0, 16));
    await putState(tx, 'synced_at', String(syncedAt));
    await tx.notify(stateChannel);
  });
};
