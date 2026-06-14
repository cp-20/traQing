import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().notNull(),
    userId: uuid('user_id').notNull(),
    channelId: uuid('channel_id').notNull(),
    content: text('content').notNull(),
    createdAt: timestamp('created_at').notNull(),
    pinned: boolean('pinned').notNull(),
    isBot: boolean('is_bot').notNull(),
  },
  (t) => ({
    userIdIndex: index('messages_user_id_idx').on(t.userId),
    channelIdIndex: index('messages_channel_id_idx').on(t.channelId),
    createdAtIndex: index('messages_created_at_idx').on(t.createdAt),
    pinnedIndex: index('messages_pinned_idx').on(t.pinned),
    userIdChannelIdIndex: index('messages_user_id_channel_id_idx').on(t.userId, t.channelId),
    userIdCreatedAtIndex: index('messages_user_id_created_at_idx').on(t.userId, t.createdAt),
  }),
);

export const channelMessageRankingSummary = pgTable(
  'channel_messages_ranking_summary',
  {
    channel: uuid('channel_id').primaryKey().notNull(),
    count: integer('count').notNull(),
  },
  (t) => ({
    countIndex: index('ch_msg_rank_sum_count_idx').on(t.count),
  }),
);

export const messagesRankingSummary = pgTable(
  'messages_ranking_summary',
  {
    user: uuid('user_id').primaryKey().notNull(),
    count: integer('count').notNull(),
  },
  (t) => ({
    countIndex: index('msg_rank_sum_count_idx').on(t.count),
  }),
);

export const messagesMonthlyTimelineSummary = pgTable('messages_monthly_timeline_summary', {
  month: text('month').primaryKey().notNull(),
  count: integer('count').notNull(),
});

export const messageStamps = pgTable(
  'message_stamps',
  {
    userId: uuid('user_id').notNull(),
    stampId: uuid('stamp_id').notNull(),
    messageId: uuid('message_id')
      .notNull()
      .references(() => messages.id),
    messageUserId: uuid('message_user_id').notNull(),
    channelId: uuid('channel_id').notNull(),
    isBot: boolean('is_bot').notNull(),
    isBotMessage: boolean('is_bot_message').notNull(),
    count: integer('count').notNull(),
    createdAt: timestamp('created_at').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.stampId, t.messageId] }),
    userIdIndex: index('message_stamps_user_id_idx').on(t.userId),
    stampIdIndex: index('message_stamps_stamp_id_idx').on(t.stampId),
    channelIdIndex: index('message_stamps_channel_id_idx').on(t.channelId),
    messageIdIndex: index('message_stamps_message_id_idx').on(t.messageId),
    messageUserIndex: index('message_stamps_message_user_id_idx').on(t.messageUserId),
    createdAtIndex: index('message_stamps_created_at_idx').on(t.createdAt),
    stampIdUserIdIndex: index('message_stamps_stamp_id_user_id_idx').on(t.stampId, t.userId),
    stampIdMessageUserIdIndex: index('message_stamps_stamp_id_message_user_id_idx').on(t.stampId, t.messageUserId),
    stampIdChannelIdIndex: index('message_stamps_stamp_id_channel_id_idx').on(t.stampId, t.channelId),
    stampIdMessageIdIndex: index('message_stamps_stamp_id_message_id_idx').on(t.stampId, t.messageId),
    userIdStampIdIndex: index('message_stamps_user_id_stamp_id_idx').on(t.userId, t.stampId),
    userIdChannelIdIndex: index('message_stamps_user_id_channel_id_idx').on(t.userId, t.channelId),
    messageUserIdChannelIdIndex: index('message_stamps_message_user_id_channel_id_idx').on(
      t.messageUserId,
      t.channelId,
    ),
  }),
);

export const stampRankingSummary = pgTable(
  'stamp_ranking_summary',
  {
    stamp: uuid('stamp_id').primaryKey().notNull(),
    count: integer('count').notNull(),
  },
  (t) => ({
    countIndex: index('stamp_rank_sum_count_idx').on(t.count),
  }),
);

export const channelStampsRankingSummary = pgTable(
  'channel_stamps_ranking_summary',
  {
    channel: uuid('channel_id').primaryKey().notNull(),
    count: integer('count').notNull(),
  },
  (t) => ({
    countIndex: index('ch_stamp_rank_sum_count_idx').on(t.count),
  }),
);

export const gaveMessageStampsRankingSummary = pgTable(
  'gave_message_stamps_ranking_summary',
  {
    user: uuid('user_id').primaryKey().notNull(),
    count: integer('count').notNull(),
  },
  (t) => ({
    countIndex: index('gave_stamp_rank_sum_count_idx').on(t.count),
  }),
);

export const receivedMessageStampsRankingSummary = pgTable(
  'received_message_stamps_ranking_summary',
  {
    messageUser: uuid('message_user_id').primaryKey().notNull(),
    count: integer('count').notNull(),
  },
  (t) => ({
    countIndex: index('recv_stamp_rank_sum_count_idx').on(t.count),
  }),
);

export const userGroupRelations = pgTable(
  'user_group_relations',
  {
    userId: uuid('user_id').notNull(),
    groupId: uuid('group_id').notNull(),
    isAdmin: boolean('is_admin').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.groupId] }),
    userIdIndex: index('user_group_relations_user_id_idx').on(t.userId),
    groupIdIndex: index('user_group_relations_group_id_idx').on(t.groupId),
  }),
);

export const tags = pgTable(
  'tags',
  {
    userId: uuid('user_id').notNull(),
    name: text('name').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.name] }),
    nameIndex: index('tags_name_idx').on(t.name),
  }),
);

export const channelSubscriptions = pgTable(
  'channel_subscriptions',
  {
    userId: uuid('user_id').notNull(),
    channelId: uuid('channel_id').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.userId, t.channelId] }),
    userIdIndex: index('channel_subscriptions_user_id_idx').on(t.userId),
    channelIdIndex: index('channel_subscriptions_channel_id_idx').on(t.channelId),
  }),
);

export const channelPins = pgTable(
  'channel_pins',
  {
    channelId: uuid('channel_id').notNull(),
    messageId: uuid('message_id').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.channelId, t.messageId] }),
    channelIdIndex: index('channel_pins_channel_id_idx').on(t.channelId),
    messageIdIndex: index('channel_pins_message_id_idx').on(t.messageId),
  }),
);

export const apiQueryMeasurements = pgTable(
  'api_query_measurements',
  {
    id: uuid('id').primaryKey().notNull().defaultRandom(),
    method: text('method').notNull(),
    path: text('path').notNull(),
    query: text('query').notNull(),
    durationMs: doublePrecision('duration_ms').notNull(),
    status: integer('status').notNull(),
    measuredAt: timestamp('measured_at').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (t) => ({
    pathIndex: index('api_query_measurements_path_idx').on(t.path),
    measuredAtIndex: index('api_query_measurements_measured_at_idx').on(t.measuredAt),
    methodPathIndex: index('api_query_measurements_method_path_idx').on(t.method, t.path),
  }),
);
