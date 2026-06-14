import { and, count, desc, eq, or } from 'drizzle-orm';
import { db } from '@/db';
import * as schema from '@/schema';

export const getUserGroupRelations = async () => {
  return await db.select().from(schema.userGroupRelations).execute();
};

export const getUserGroupRanking = async (groupBy: 'user' | 'group') => {
  const groupByColumn = {
    user: schema.userGroupRelations.userId,
    group: schema.userGroupRelations.groupId,
  }[groupBy];

  return await db
    .select({
      group: groupByColumn,
      count: count(),
    })
    .from(schema.userGroupRelations)
    .groupBy(groupByColumn)
    .orderBy(desc(count()))
    .execute();
};

export const insertUserGroupRelations = async (relations: { userId: string; groupId: string; isAdmin: boolean }[]) => {
  if (relations.length === 0) return;

  await db.insert(schema.userGroupRelations).values(relations).onConflictDoNothing().execute();
};

export const deleteUserGroupRelations = async (relations: { userId: string; groupId: string }[]) => {
  if (relations.length === 0) return;

  await db
    .delete(schema.userGroupRelations)
    .where(
      or(
        ...relations.map((relation) =>
          and(
            eq(schema.userGroupRelations.userId, relation.userId),
            eq(schema.userGroupRelations.groupId, relation.groupId),
          ),
        ),
      ),
    )
    .execute();
};
