import { DAY, HOUR } from '@/shared/time';
import { sql } from '../db/client';
import { monthOf } from '../db/rollup';
import { type Message, TraqError, traq } from '../traq/client';

type Log = (message: string) => void;

const pageSize = 100;

// 一時的な失敗だけをやり直す。回数に上限を設け、traQが止まっている間に問い合わせ続けないようにする。
export const withRetry = async <T>(request: () => Promise<T>, delays = [1, 2, 4, 8, 16]): Promise<T> => {
  for (const delay of delays) {
    try {
      return await request();
    } catch (error) {
      if (error instanceof TraqError && error.status < 500 && error.status !== 429) throw error;
      await Bun.sleep(delay * 1000);
    }
  }
  return request();
};

// 取得した投稿とスタンプをDBに反映し、集計を作り直す必要のある月を返す。
// 編集された本文と、取り消されたスタンプも反映する。
export const storeMessages = async (messages: Message[], isBot: (userId: string) => boolean): Promise<Set<number>> => {
  const months = new Set<number>();
  if (messages.length === 0) return months;
  const posts = messages.map((message) => ({
    id: message.id,
    user_id: message.userId,
    channel_id: message.channelId,
    // PostgreSQLのtextにはNUL文字を保存できない。
    content: message.content.replaceAll('\u0000', ''),
    created_at: message.createdAt,
    pinned: message.pinned,
    is_bot: isBot(message.userId),
  }));
  const stamps = messages.flatMap((message) =>
    message.stamps.map((stamp) => ({
      user_id: stamp.userId,
      stamp_id: stamp.stampId,
      message_id: message.id,
      message_user_id: message.userId,
      channel_id: message.channelId,
      // 列名と意味が食い違っている。is_botは投稿者、is_bot_messageはスタンプをつけた人がBotかを表す。
      is_bot: isBot(message.userId),
      is_bot_message: isBot(stamp.userId),
      count: stamp.count,
      created_at: stamp.createdAt,
    })),
  );
  const postedAt = new Map(messages.map((message) => [message.id, Date.parse(message.createdAt)]));

  await sql.begin(async (tx) => {
    const changedPosts: { id: string }[] = await tx`
      INSERT INTO messages (id, user_id, channel_id, content, created_at, pinned, is_bot)
      SELECT id, user_id, channel_id, content, created_at AT TIME ZONE 'UTC', pinned, is_bot
      FROM jsonb_to_recordset(${posts}::jsonb) AS incoming (
        id uuid, user_id uuid, channel_id uuid, content text, created_at timestamptz, pinned boolean, is_bot boolean)
      ON CONFLICT (id) DO UPDATE SET content = excluded.content, pinned = excluded.pinned
      WHERE messages.content <> excluded.content OR messages.pinned <> excluded.pinned
      RETURNING id`;
    const removed: { message_id: string; created_at: Date }[] = await tx`
      DELETE FROM message_stamps WHERE message_id = ANY(${tx.array([...postedAt.keys()], 'uuid')})
        AND NOT EXISTS (
          SELECT FROM jsonb_to_recordset(${stamps}::jsonb) AS incoming (user_id uuid, stamp_id uuid, message_id uuid)
          WHERE incoming.message_id = message_stamps.message_id
            AND incoming.user_id = message_stamps.user_id AND incoming.stamp_id = message_stamps.stamp_id)
      RETURNING message_id, created_at`;
    const added: { message_id: string; created_at: Date }[] = await tx`
      INSERT INTO message_stamps
        (user_id, stamp_id, message_id, message_user_id, channel_id, is_bot, is_bot_message, count, created_at)
      SELECT user_id, stamp_id, message_id, message_user_id, channel_id, is_bot, is_bot_message, count,
             created_at AT TIME ZONE 'UTC'
      FROM jsonb_to_recordset(${stamps}::jsonb) AS incoming (
        user_id uuid, stamp_id uuid, message_id uuid, message_user_id uuid, channel_id uuid,
        is_bot boolean, is_bot_message boolean, count integer, created_at timestamptz)
      ON CONFLICT (user_id, stamp_id, message_id) DO UPDATE SET count = excluded.count
      WHERE message_stamps.count <> excluded.count
      RETURNING message_id, created_at`;
    for (const { id } of changedPosts) months.add(monthOf(postedAt.get(id) ?? 0));
    for (const stamp of [...removed, ...added]) {
      months.add(monthOf(+stamp.created_at));
      months.add(monthOf(postedAt.get(stamp.message_id) ?? 0));
    }
  });
  return months;
};

export type FetchOptions = {
  // この時刻より後の投稿を取得する。省くとすべて取得する。
  after?: number;
  before?: number;
  log?: Log;
};

// 新しい投稿から順にさかのぼって取り込む。
export const syncMessages = async ({ after, before = Date.now(), log }: FetchOptions): Promise<Set<number>> => {
  const bots = new Set((await withRetry(traq.users)).filter((user) => user.bot).map((user) => user.id));
  const months = new Set<number>();
  let cursor = before;
  let count = 0;
  let previous = new Set<string>();
  while (true) {
    const { hits } = await withRetry(() =>
      traq.searchMessages({
        limit: pageSize,
        before: new Date(cursor).toISOString(),
        after: after === undefined ? undefined : new Date(after).toISOString(),
      }),
    );
    const fresh = hits.filter(({ id }) => !previous.has(id));
    for (const month of await storeMessages(fresh, (id) => bots.has(id))) months.add(month);
    count += fresh.length;
    const oldest = hits.at(-1)?.createdAt;
    if (count % 10_000 < pageSize && count >= pageSize) log?.(`${count}件の投稿を取得しました (${oldest} まで)`);
    if (hits.length < pageSize || oldest === undefined || fresh.length === 0) break;
    previous = new Set(hits.map(({ id }) => id));
    // 同じ時刻の投稿がページの境目で分かれても漏れないよう、1ミリ秒だけ重ねて取得する。
    cursor = Date.parse(oldest) + 1;
  }
  log?.(`${count}件の投稿を取得し、${months.size}か月分の集計を更新します`);
  return months;
};

// ふだんは直近だけを見る。スタンプは後からもつくため、1時間に1回は1週間分をさかのぼる。
export const lookback = { recent: 3 * HOUR, deep: 7 * DAY };
