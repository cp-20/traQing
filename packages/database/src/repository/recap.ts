import { and, asc, count, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { messageStamps, messages } from '@/schema';

export const RecapQuerySchema = z.object({
  userId: z.guid(),
  year: z
    .string()
    .regex(/^[1-9]\d{3}$/)
    .transform(Number),
});
type RecapQuery = z.infer<typeof RecapQuerySchema>;

// created_at はUTCの timestamp without time zone。WHEREでは列を加工せず、JSTの年初をUTCに変換する。
const startOfYear = (year: number) => new Date(Date.UTC(year, 0, 1, -9));
const inYear = (column: typeof messages.createdAt | typeof messageStamps.createdAt, year: number) =>
  and(gte(column, startOfYear(year)), lt(column, startOfYear(year + 1)));

const characterCount = sql<number>`coalesce(sum(length(${messages.content})), 0)`.mapWith(Number);
const day = sql<number | null>`extract(doy from ${messages.createdAt} + interval '9 hours')::int`;
const hour = sql<number | null>`extract(hour from ${messages.createdAt} + interval '9 hours')::int`;
const month = sql<number | null>`extract(month from ${messageStamps.createdAt} + interval '9 hours')::int`;

const getPosts = async ({ userId, year }: RecapQuery) => {
  // GROUPING SETS では集計軸以外がNULLになる。日別・時刻別・チャンネル別を1回の走査で求める。
  const rows = await db
    .select({
      day,
      hour,
      channel: sql<string | null>`${messages.channelId}`,
      count: count(),
      characters: characterCount,
    })
    .from(messages)
    .where(and(eq(messages.userId, userId), inYear(messages.createdAt, year)))
    .groupBy(sql`grouping sets ((${day}), (${hour}), (${messages.channelId}))`)
    .orderBy(desc(count()), asc(messages.channelId));

  const days = Array<number>((+startOfYear(year + 1) - +startOfYear(year)) / 86400000).fill(0);
  const hours = Array<number>(24).fill(0);
  const channels = [];
  let total = 0;
  let characters = 0;
  for (const row of rows) {
    if (row.day !== null) {
      days[row.day - 1] = row.count;
      total += row.count;
      characters += row.characters;
    }
    if (row.hour !== null) hours[row.hour] = row.count;
    if (row.channel !== null) channels.push({ channel: row.channel, count: row.count });
  }
  return { total, characters, days, hours, channels };
};

const getReactions = async ({ userId, year }: RecapQuery, direction: 'given' | 'received') => {
  const given = direction === 'given';
  const user = given ? messageStamps.userId : messageStamps.messageUserId;
  const { channelId, stampId, createdAt } = messageStamps;
  // ランキングと同じく連打数ではなく、ユーザー・スタンプ・メッセージの組を1件とする。
  const rows = await db
    .select({
      month,
      stamp: sql<string | null>`${stampId}`,
      channel: given ? sql<string | null>`${channelId}` : sql<null>`null`,
      count: count(),
    })
    .from(messageStamps)
    .where(and(eq(user, userId), inYear(createdAt, year)))
    .groupBy(sql`grouping sets ((${month}), (${stampId}) ${given ? sql`, (${channelId})` : sql.empty()})`)
    .orderBy(desc(count()), asc(stampId), ...(given ? [asc(channelId)] : []));

  const months = Array<number>(12).fill(0);
  const channels = [];
  const stamps = [];
  let total = 0;
  for (const row of rows) {
    if (row.month !== null) {
      months[row.month - 1] = row.count;
      total += row.count;
    }
    if (row.channel !== null) channels.push({ channel: row.channel, count: row.count });
    if (row.stamp !== null) stamps.push({ stamp: row.stamp, count: row.count });
  }
  return { total, months, channels, stamps };
};

export const getRecapHighlights = ({ userId, year, stampId }: RecapQuery & { stampId?: string }) =>
  db
    .select({ message: messageStamps.messageId, count: count() })
    .from(messageStamps)
    .where(
      and(
        eq(messageStamps.messageUserId, userId),
        inYear(messageStamps.createdAt, year),
        stampId ? eq(messageStamps.stampId, stampId) : undefined,
      ),
    )
    .groupBy(messageStamps.messageId)
    .orderBy(desc(count()), asc(messageStamps.messageId))
    .limit(10)
    .execute();

const getPreviousTotals = async ({ userId, year }: RecapQuery) => {
  const reactions = (user: typeof messageStamps.userId | typeof messageStamps.messageUserId) =>
    db
      .select({ count: count() })
      .from(messageStamps)
      .where(and(eq(user, userId), inYear(messageStamps.createdAt, year - 1)));
  const [[posts], [given], [received]] = await Promise.all([
    db
      .select({ messages: count(), characters: characterCount })
      .from(messages)
      .where(and(eq(messages.userId, userId), inYear(messages.createdAt, year - 1))),
    reactions(messageStamps.userId),
    reactions(messageStamps.messageUserId),
  ]);
  return { ...posts, given: given.count, received: received.count };
};

export const getRecap = async (query: RecapQuery) => {
  const [posts, given, received, previous, highlights] = await Promise.all([
    getPosts(query),
    getReactions(query, 'given'),
    getReactions(query, 'received'),
    getPreviousTotals(query),
    getRecapHighlights(query),
  ]);
  return {
    current: { messages: posts.total, characters: posts.characters, given: given.total, received: received.total },
    previous,
    days: posts.days,
    hours: posts.hours,
    givenMonths: given.months,
    receivedMonths: received.months,
    channelCount: posts.channels.length,
    channels: posts.channels.slice(0, 10),
    stampChannels: given.channels.slice(0, 10),
    givenStamps: given.stamps,
    receivedStamps: received.stamps,
    highlights,
  };
};

// 全体との比較を開いたときだけ実行する。年単位で共有できるよう、ユーザーIDや投稿本文を保持しない。
export const getRecapYearStats = async (year: number) => {
  const { stampId, userId, messageUserId, createdAt } = messageStamps;
  const [posts, reactions, stamps] = await Promise.all([
    db
      .select({ messages: count(), characters: characterCount })
      .from(messages)
      .where(inYear(messages.createdAt, year))
      .groupBy(messages.userId),
    db
      .select({ given: sql<boolean>`${userId} is not null`, count: count() })
      .from(messageStamps)
      .where(inYear(createdAt, year))
      .groupBy(sql`grouping sets ((${userId}), (${messageUserId}))`),
    db
      .select({
        stamp: stampId,
        given: sql<number>`count(*)::float8 / count(distinct ${userId})`,
        received: sql<number>`count(*)::float8 / count(distinct ${messageUserId})`,
      })
      .from(messageStamps)
      .where(inYear(createdAt, year))
      .groupBy(stampId),
  ]);
  return {
    messages: posts.map((p) => p.messages),
    characters: posts.map((p) => p.characters),
    given: reactions.filter((r) => r.given).map((r) => r.count),
    received: reactions.filter((r) => !r.given).map((r) => r.count),
    means: new Map(stamps.map((s) => [s.stamp, s])),
  };
};
