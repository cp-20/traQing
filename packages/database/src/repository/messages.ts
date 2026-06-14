import { and, asc, count, desc, eq, gt, lt, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import * as schema from '@/schema';
import { queryBooleanSchema, sqlGetDate, sqlGetHour, sqlGetMonth } from '@/util';

type Message = typeof schema.messages.$inferSelect;

const incrementMap = <K>(map: Map<K, number>, key: K, increment = 1) => {
  map.set(key, (map.get(key) ?? 0) + increment);
};

export const insertMessages = async (messages: Message[]) => {
  if (messages.length === 0) return [];

  return await db.transaction(async (tx) => {
    const insertedMessages = await tx
      .insert(schema.messages)
      .values(messages)
      .onConflictDoNothing()
      .returning()
      .execute();

    if (insertedMessages.length === 0) return insertedMessages;

    const channelCounts = new Map<string, number>();
    const userCounts = new Map<string, number>();
    const monthCounts = new Map<string, number>();

    for (const message of insertedMessages) {
      const month = message.createdAt.toISOString().slice(0, 7);

      incrementMap(channelCounts, message.channelId);
      incrementMap(userCounts, message.userId);
      incrementMap(monthCounts, month);
    }

    await tx
      .insert(schema.channelMessageRankingSummary)
      .values([...channelCounts].map(([channel, count]) => ({ channel, count })))
      .onConflictDoUpdate({
        target: schema.channelMessageRankingSummary.channel,
        set: { count: sql`${schema.channelMessageRankingSummary.count} + excluded.count` },
      })
      .execute();
    await tx
      .insert(schema.messagesRankingSummary)
      .values([...userCounts].map(([user, count]) => ({ user, count })))
      .onConflictDoUpdate({
        target: schema.messagesRankingSummary.user,
        set: { count: sql`${schema.messagesRankingSummary.count} + excluded.count` },
      })
      .execute();
    await tx
      .insert(schema.messagesMonthlyTimelineSummary)
      .values([...monthCounts].map(([month, count]) => ({ month, count })))
      .onConflictDoUpdate({
        target: schema.messagesMonthlyTimelineSummary.month,
        set: { count: sql`${schema.messagesMonthlyTimelineSummary.count} + excluded.count` },
      })
      .execute();

    return insertedMessages;
  });
};

export const MessagesQuerySchema = z
  .object({
    userId: z.string(),
    channelId: z.string(),
    before: z.coerce.date(),
    after: z.coerce.date(),
    isBot: queryBooleanSchema,
    groupBy: z.union([
      z.literal('month'),
      z.literal('day'),
      z.literal('hour'),
      z.literal('user'),
      z.literal('channel'),
    ]),
    orderBy: z.union([z.literal('date'), z.literal('target')]),
    order: z.union([z.literal('asc'), z.literal('desc')]),
    limit: z.preprocess((x) => Number(x), z.number().int().positive()),
    offset: z.preprocess((x) => Number(x), z.number().int().nonnegative()),
    target: z.union([z.literal('count'), z.literal('contentSum')]),
  })
  .partial();

export type MessagesQuery = z.infer<typeof MessagesQuerySchema>;

export type GetMessagesResult<Q extends MessagesQuery> = Promise<
  Array<
    {
      [K in Q extends { groupBy: infer U } ? (U extends undefined ? never : U) : never]: string;
    } & {
      [K in Q extends { target: infer U } ? (U extends undefined ? never : U) : never]: number;
    }
  >
>;

export const getMessages = async (query: MessagesQuery): GetMessagesResult<MessagesQuery> => {
  const select = {
    month: sqlGetMonth(schema.messages.createdAt),
    day: sqlGetDate(schema.messages.createdAt),
    hour: sqlGetHour(schema.messages.createdAt),
    user: schema.messages.userId,
    channel: schema.messages.channelId,
  }[query.groupBy ?? 'day'];

  const target = {
    count: count(),
    contentSum: sum(sql`length(${schema.messages.content})`),
  }[query.target ?? 'count'];

  const groupBy = {
    month: sqlGetMonth(schema.messages.createdAt),
    day: sqlGetDate(schema.messages.createdAt),
    hour: sqlGetHour(schema.messages.createdAt),
    user: schema.messages.userId,
    channel: schema.messages.channelId,
  }[query.groupBy ?? 'day'];

  const order = query.order === 'asc' ? asc : desc;

  const orderBy = {
    date: query.groupBy ? order(groupBy) : order(schema.messages.createdAt),
    target: order(target),
  }[query.orderBy ?? 'target'];

  const conditions = [
    query.userId && eq(schema.messages.userId, query.userId),
    query.channelId && eq(schema.messages.channelId, query.channelId),
    query.after && gt(schema.messages.createdAt, query.after),
    query.before && lt(schema.messages.createdAt, query.before),
    query.isBot !== undefined && eq(schema.messages.isBot, query.isBot),
  ];

  const initialQuery = db
    .select({
      ...(query.groupBy ? { [query.groupBy]: select } : {}),
      [query.target ?? 'count']: target,
    })
    .from(schema.messages)
    .where(and(...conditions.filter((x) => !!x)))
    .orderBy(orderBy)
    .limit(Math.min(query?.limit ?? 10000, 10000))
    .offset(query?.offset ?? 0);

  const finalQuery = query.groupBy ? initialQuery.groupBy(groupBy) : initialQuery;

  const results = await finalQuery.execute();

  return results;
};

export const MessageContentsQuerySchema = z
  .object({
    userId: z.string(),
    channelId: z.string(),
    before: z.coerce.date(),
    after: z.coerce.date(),
    isBot: queryBooleanSchema,
    limit: z.preprocess((x) => Number(x), z.number().int().positive()),
    offset: z.preprocess((x) => Number(x), z.number().int().nonnegative()),
  })
  .partial();

export type MessageContentsQuery = z.infer<typeof MessageContentsQuerySchema>;

export const getMessageContents = async (query: MessageContentsQuery) => {
  const conditions = [
    query.userId && eq(schema.messages.userId, query.userId),
    query.channelId && eq(schema.messages.channelId, query.channelId),
    query.after && gt(schema.messages.createdAt, query.after),
    query.before && lt(schema.messages.createdAt, query.before),
    query.isBot && eq(schema.messages.isBot, query.isBot),
  ];

  const results = await db
    .select({ content: schema.messages.content })
    .from(schema.messages)
    .where(and(...conditions.filter((x) => !!x)))
    .orderBy(asc(schema.messages.createdAt))
    .limit(query.limit ?? 10000)
    .offset(query.offset ?? 0)
    .execute();

  return results;
};

export const getLastMessageCreatedAt = async () => {
  const message = await db
    .select({ createdAt: schema.messages.createdAt })
    .from(schema.messages)
    .orderBy(desc(schema.messages.createdAt))
    .limit(1)
    .execute();

  return message.at(0)?.createdAt;
};

export const dropMessages = async () => {
  await db.transaction(async (tx) => {
    await tx.delete(schema.channelMessageRankingSummary).execute();
    await tx.delete(schema.messagesRankingSummary).execute();
    await tx.delete(schema.messagesMonthlyTimelineSummary).execute();
    await tx.delete(schema.messages).execute();
  });
};
