import type { Fragment } from './client';
import type { RawKind, RawParams } from '@/shared/queries';
import { sql } from './client';

const local = sql`(created_at + interval '9 hours')`;
const times = {
  month: sql`to_char(${local}, 'YYYY-MM')`,
  day: sql`to_char(${local}, 'YYYY-MM-DD')`,
  hour: sql`to_char(${local}, 'HH24')`,
};

export const rawColumns = {
  messages: { ...times, user: sql`user_id`, channel: sql`channel_id` },
  stamps: {
    ...times,
    user: sql`user_id`,
    message: sql`message_id`,
    messageUser: sql`message_user_id`,
    channel: sql`channel_id`,
    stamp: sql`stamp_id`,
  },
} satisfies Record<RawKind, Record<string, Fragment>>;

export const rawLimit = 10_000;

export type RawRow = Record<string, string | number | null>;

// 外部のスクリプトとAPIプレイグラウンドのための、自由な集計。
export const queryRaw = async (kind: RawKind, query: Omit<RawParams, 'kind'>): Promise<RawRow[]> => {
  const columns: Record<string, Fragment> = rawColumns[kind];
  const column = query.groupBy ? columns[query.groupBy] : undefined;
  const target = query.target === 'contentSum' ? 'contentSum' : 'count';
  const value = target === 'contentSum' ? sql`coalesce(sum(length(content)), 0)::float8` : sql`count(*)::int`;
  // まとめないときは1行だけなので、並べ替えはいらない。
  const direction = query.order === 'asc' ? sql`ASC` : sql`DESC`;
  const grouping = column
    ? sql`GROUP BY 1 ORDER BY ${query.orderBy === 'date' ? sql`1` : sql`2`} ${direction}, 1`
    : sql``;
  const rows: [string | null, number][] = await sql`
    SELECT ${column ?? sql`NULL`}, ${value} FROM ${kind === 'messages' ? sql`messages` : sql`message_stamps`}
    WHERE true
      ${query.userId ? sql`AND user_id = ${query.userId}` : sql``}
      ${query.messageUserId ? sql`AND message_user_id = ${query.messageUserId}` : sql``}
      ${query.channelId ? sql`AND channel_id = ${query.channelId}` : sql``}
      ${query.stampId ? sql`AND stamp_id = ${query.stampId}` : sql``}
      ${query.after ? sql`AND created_at > ${new Date(query.after)}` : sql``}
      ${query.before ? sql`AND created_at < ${new Date(query.before)}` : sql``}
      ${query.isBot === undefined ? sql`` : sql`AND is_bot = ${query.isBot}`}
    ${grouping} LIMIT ${Math.min(query.limit ?? rawLimit, rawLimit)} OFFSET ${query.offset ?? 0}`.values();
  return rows.map(([key, count]) => ({ ...(query.groupBy && { [query.groupBy]: key }), [target]: count }));
};
