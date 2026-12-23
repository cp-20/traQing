import type { CurrentKind } from '@/shared/types';
import { sql } from './client';
import type { Counts } from './stats';

// 所属・タグ・購読の、今の件数を多い順に返す。
export const countCurrent = async (kind: CurrentKind): Promise<Counts> => {
  const query = {
    members: () => sql`SELECT group_id::text, count(*)::int FROM user_group_relations GROUP BY 1 ORDER BY 2 DESC, 1`,
    groups: () => sql`SELECT user_id::text, count(*)::int FROM user_group_relations GROUP BY 1 ORDER BY 2 DESC, 1`,
    tags: () => sql`SELECT name, count(*)::int FROM tags GROUP BY 1 ORDER BY 2 DESC, 1`,
    taggedUsers: () => sql`SELECT user_id::text, count(*)::int FROM tags GROUP BY 1 ORDER BY 2 DESC, 1`,
    subscribers: () =>
      sql`SELECT channel_id::text, count(*)::int FROM channel_subscriptions GROUP BY 1 ORDER BY 2 DESC, 1`,
  }[kind];
  const rows: [string, number][] = await query().values();
  return {
    keys: rows.map(([key]) => key),
    counts: rows.map(([, count]) => count),
    chars: [],
    total: rows.reduce((sum, [, count]) => sum + count, 0),
  };
};

// タグごとの、付いている人。
export const taggedUsers = async (names: string[]): Promise<Map<string, string[]>> => {
  const result = new Map(names.map((name): [string, string[]] => [name, []]));
  if (names.length === 0) return result;
  const rows: [string, string][] = await sql`
    SELECT name, user_id::text FROM tags WHERE name = ANY(${sql.array(names, 'text')})`.values();
  for (const [name, id] of rows) result.get(name)?.push(id);
  return result;
};

export const userTags = async (userId: string): Promise<string[]> => {
  const rows: [string][] = await sql`SELECT name FROM tags WHERE user_id = ${userId} ORDER BY name`.values();
  return rows.map(([name]) => name);
};
