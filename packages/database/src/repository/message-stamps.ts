import { sql } from 'drizzle-orm';
import { db } from '@/db';
import * as schema from '@/schema';

type MessageStamp = typeof schema.messageStamps.$inferSelect;

const incrementMap = <K>(map: Map<K, number>, key: K, increment = 1) => {
  map.set(key, (map.get(key) ?? 0) + increment);
};

export const insertMessageStamps = async (stamps: MessageStamp[]) => {
  if (stamps.length === 0) return [];

  return await db.transaction(async (tx) => {
    const insertedStamps = await tx
      .insert(schema.messageStamps)
      .values(stamps)
      .onConflictDoNothing()
      .returning()
      .execute();

    if (insertedStamps.length === 0) return insertedStamps;

    const stampCounts = new Map<string, number>();
    const channelCounts = new Map<string, number>();
    const gaveUserCounts = new Map<string, number>();
    const receivedUserCounts = new Map<string, number>();

    for (const stamp of insertedStamps) {
      incrementMap(stampCounts, stamp.stampId);
      incrementMap(channelCounts, stamp.channelId);
      incrementMap(gaveUserCounts, stamp.userId);
      incrementMap(receivedUserCounts, stamp.messageUserId);
    }

    await tx
      .insert(schema.stampRankingSummary)
      .values([...stampCounts].map(([stamp, count]) => ({ stamp, count })))
      .onConflictDoUpdate({
        target: schema.stampRankingSummary.stamp,
        set: { count: sql`${schema.stampRankingSummary.count} + excluded.count` },
      })
      .execute();
    await tx
      .insert(schema.channelStampsRankingSummary)
      .values([...channelCounts].map(([channel, count]) => ({ channel, count })))
      .onConflictDoUpdate({
        target: schema.channelStampsRankingSummary.channel,
        set: { count: sql`${schema.channelStampsRankingSummary.count} + excluded.count` },
      })
      .execute();
    await tx
      .insert(schema.gaveMessageStampsRankingSummary)
      .values([...gaveUserCounts].map(([user, count]) => ({ user, count })))
      .onConflictDoUpdate({
        target: schema.gaveMessageStampsRankingSummary.user,
        set: { count: sql`${schema.gaveMessageStampsRankingSummary.count} + excluded.count` },
      })
      .execute();
    await tx
      .insert(schema.receivedMessageStampsRankingSummary)
      .values([...receivedUserCounts].map(([messageUser, count]) => ({ messageUser, count })))
      .onConflictDoUpdate({
        target: schema.receivedMessageStampsRankingSummary.messageUser,
        set: { count: sql`${schema.receivedMessageStampsRankingSummary.count} + excluded.count` },
      })
      .execute();

    return insertedStamps;
  });
};
