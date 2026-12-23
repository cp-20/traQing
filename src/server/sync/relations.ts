import type { Executor } from '../db/client';
import { sql } from '../db/client';
import { TraqError, traq } from '../traq/client';
import { withRetry } from './messages';

// 1件ずつ問い合わせるため、traQに負荷をかけないよう間隔を空ける。
const interval = 100;

const collect = async <T, R>(items: T[], load: (item: T) => Promise<R[]>, pause: number) => {
  const rows: R[] = [];
  for (const item of items) {
    try {
      rows.push(...(await withRetry(() => load(item))));
    } catch (error) {
      // 見られないチャンネルや、途中で消えたユーザーは飛ばす。
      if (!(error instanceof TraqError && (error.status === 403 || error.status === 404))) throw error;
    }
    await Bun.sleep(pause);
  }
  return rows;
};

const replace = async (tx: Executor, table: string, columns: string, types: string, rows: object[]) => {
  await tx`DELETE FROM ${sql(table)}`;
  await tx.unsafe(
    `INSERT INTO ${table} (${columns}) SELECT DISTINCT ${columns} FROM jsonb_to_recordset($1::jsonb) AS incoming (${types})`,
    [rows],
  );
};

// グループの所属・タグ・チャンネルの購読を、traQの今の状態に置き換える。
export const syncRelations = async (log: (message: string) => void, pause = interval) => {
  const [users, groups, channels] = await Promise.all([
    withRetry(traq.users),
    withRetry(traq.groups),
    withRetry(traq.channels),
  ]);
  const members = groups.flatMap((group) =>
    group.members.map((member) => ({
      user_id: member.id,
      group_id: group.id,
      is_admin: group.admins.includes(member.id),
    })),
  );
  const tags = await collect(
    users,
    async ({ id }) => (await traq.user(id)).tags.map(({ tag }) => ({ user_id: id, name: tag })),
    pause,
  );
  const subscriptions = await collect(
    channels,
    async ({ id }) => (await traq.channelSubscribers(id)).map((user) => ({ user_id: user, channel_id: id })),
    pause,
  );
  await sql.begin(async (tx) => {
    await replace(
      tx,
      'user_group_relations',
      'user_id, group_id, is_admin',
      'user_id uuid, group_id uuid, is_admin boolean',
      members,
    );
    await replace(tx, 'tags', 'user_id, name', 'user_id uuid, name text', tags);
    await replace(tx, 'channel_subscriptions', 'user_id, channel_id', 'user_id uuid, channel_id uuid', subscriptions);
  });
  log(`グループ所属${members.length}件、タグ${tags.length}件、購読${subscriptions.length}件を更新しました`);
};
