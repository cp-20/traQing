import { asc, count, desc } from 'drizzle-orm';
import { db } from '@/db';
import {
  type DatabaseLoggerOptions,
  formatDuration,
  getLogger,
  getPerformanceTimestamp,
  runLoggedStep,
} from '@/logger';
import * as schema from '@/schema';
import { sqlGetMonth } from '@/util';

export const getChannelMessageRanking = async () => {
  return await db
    .select()
    .from(schema.channelMessageRankingSummary)
    .orderBy(desc(schema.channelMessageRankingSummary.count))
    .execute();
};

export const getMessagesRanking = async () => {
  return await db
    .select()
    .from(schema.messagesRankingSummary)
    .orderBy(desc(schema.messagesRankingSummary.count))
    .execute();
};

export const getMessagesTimeline = async () => {
  return await db
    .select()
    .from(schema.messagesMonthlyTimelineSummary)
    .orderBy(asc(schema.messagesMonthlyTimelineSummary.month))
    .execute();
};

export const getStampRanking = async () => {
  return await db.select().from(schema.stampRankingSummary).orderBy(desc(schema.stampRankingSummary.count)).execute();
};

export const getChannelStampsRanking = async () => {
  return await db
    .select()
    .from(schema.channelStampsRankingSummary)
    .orderBy(desc(schema.channelStampsRankingSummary.count))
    .execute();
};

export const getGaveMessageStampsRanking = async () => {
  return await db
    .select()
    .from(schema.gaveMessageStampsRankingSummary)
    .orderBy(desc(schema.gaveMessageStampsRankingSummary.count))
    .execute();
};

export const getReceivedMessageStampsRanking = async () => {
  return await db
    .select()
    .from(schema.receivedMessageStampsRankingSummary)
    .orderBy(desc(schema.receivedMessageStampsRankingSummary.count))
    .execute();
};

export const rebuildRankingSummaries = async (options: DatabaseLoggerOptions = {}) => {
  const logger = getLogger(options);
  const startedAt = getPerformanceTimestamp();
  logger.info('started');

  await db.transaction(async (tx) => {
    await runLoggedStep(logger, 'clear summary tables', async () => {
      await tx.delete(schema.channelMessageRankingSummary).execute();
      await tx.delete(schema.messagesRankingSummary).execute();
      await tx.delete(schema.messagesMonthlyTimelineSummary).execute();
      await tx.delete(schema.stampRankingSummary).execute();
      await tx.delete(schema.channelStampsRankingSummary).execute();
      await tx.delete(schema.gaveMessageStampsRankingSummary).execute();
      await tx.delete(schema.receivedMessageStampsRankingSummary).execute();
    });

    await runLoggedStep(logger, 'rebuild channel message ranking', () =>
      tx.insert(schema.channelMessageRankingSummary).select(
        tx
          .select({
            channel: schema.messages.channelId,
            count: count().as('count'),
          })
          .from(schema.messages)
          .groupBy(schema.messages.channelId),
      ),
    );
    await runLoggedStep(logger, 'rebuild message user ranking', () =>
      tx.insert(schema.messagesRankingSummary).select(
        tx
          .select({
            user: schema.messages.userId,
            count: count().as('count'),
          })
          .from(schema.messages)
          .groupBy(schema.messages.userId),
      ),
    );
    await runLoggedStep(logger, 'rebuild message monthly timeline', () =>
      tx.insert(schema.messagesMonthlyTimelineSummary).select(
        tx
          .select({
            month: sqlGetMonth(schema.messages.createdAt).as('month'),
            count: count().as('count'),
          })
          .from(schema.messages)
          .groupBy(sqlGetMonth(schema.messages.createdAt)),
      ),
    );
    await runLoggedStep(logger, 'rebuild stamp ranking', () =>
      tx.insert(schema.stampRankingSummary).select(
        tx
          .select({
            stamp: schema.messageStamps.stampId,
            count: count().as('count'),
          })
          .from(schema.messageStamps)
          .groupBy(schema.messageStamps.stampId),
      ),
    );
    await runLoggedStep(logger, 'rebuild channel stamp ranking', () =>
      tx.insert(schema.channelStampsRankingSummary).select(
        tx
          .select({
            channel: schema.messageStamps.channelId,
            count: count().as('count'),
          })
          .from(schema.messageStamps)
          .groupBy(schema.messageStamps.channelId),
      ),
    );
    await runLoggedStep(logger, 'rebuild gave stamp ranking', () =>
      tx.insert(schema.gaveMessageStampsRankingSummary).select(
        tx
          .select({
            user: schema.messageStamps.userId,
            count: count().as('count'),
          })
          .from(schema.messageStamps)
          .groupBy(schema.messageStamps.userId),
      ),
    );
    await runLoggedStep(logger, 'rebuild received stamp ranking', () =>
      tx.insert(schema.receivedMessageStampsRankingSummary).select(
        tx
          .select({
            messageUser: schema.messageStamps.messageUserId,
            count: count().as('count'),
          })
          .from(schema.messageStamps)
          .groupBy(schema.messageStamps.messageUserId),
      ),
    );
  });

  logger.info(`finished (${formatDuration(startedAt)})`);
};
