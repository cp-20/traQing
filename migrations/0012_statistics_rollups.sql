-- 時刻で絞る集計を索引だけで完結させる。絞り込む列と時刻を先頭に置き、集計に使う列を INCLUDE に持つ。
CREATE INDEX "messages_user_time_idx" ON "messages" ("user_id", "created_at") INCLUDE ("channel_id");
CREATE INDEX "messages_channel_time_idx" ON "messages" ("channel_id", "created_at") INCLUDE ("user_id", "is_bot");
CREATE INDEX "message_stamps_user_time_idx" ON "message_stamps" ("user_id", "created_at") INCLUDE ("stamp_id", "channel_id", "message_user_id", "is_bot");
CREATE INDEX "message_stamps_message_user_time_idx" ON "message_stamps" ("message_user_id", "created_at") INCLUDE ("stamp_id", "channel_id", "user_id", "message_id", "is_bot_message");
CREATE INDEX "message_stamps_channel_time_idx" ON "message_stamps" ("channel_id", "created_at") INCLUDE ("stamp_id", "user_id", "message_id", "is_bot", "is_bot_message");
CREATE INDEX "message_stamps_stamp_time_idx" ON "message_stamps" ("stamp_id", "created_at") INCLUDE ("user_id", "message_user_id", "channel_id", "message_id", "is_bot", "is_bot_message");

-- 上の索引か主キーで代わりが利く索引を消す。
DROP INDEX IF EXISTS "messages_user_id_idx", "messages_channel_id_idx", "messages_pinned_idx", "messages_user_id_channel_id_idx", "messages_user_id_created_at_idx";
DROP INDEX IF EXISTS "message_stamps_user_id_idx", "message_stamps_stamp_id_idx", "message_stamps_channel_id_idx", "message_stamps_message_user_id_idx", "message_stamps_stamp_id_user_id_idx", "message_stamps_stamp_id_message_user_id_idx", "message_stamps_stamp_id_channel_id_idx", "message_stamps_stamp_id_message_id_idx", "message_stamps_user_id_stamp_id_idx", "message_stamps_user_id_channel_id_idx", "message_stamps_message_user_id_channel_id_idx";
-- 日付を文字列にして引く索引は、下の集計表で要らなくなる。関数は、1.xに戻したときに使うので残す。
DROP INDEX IF EXISTS "idx_month_on_messages_created_at", "idx_date_on_messages_created_at", "idx_hour_on_messages_created_at";
DROP INDEX IF EXISTS "idx_month_on_message_stamps_created_at", "idx_date_on_message_stamps_created_at", "idx_hour_on_message_stamps_created_at";

-- 日本時間の月ごとの集計。端数の日は生テーブルから数えて足す。
-- kind: 1 投稿者 / 2 投稿先 / 3 スタンプをつけた人 / 4 スタンプをもらった人 / 5 スタンプのチャンネル / 6 スタンプ
CREATE TABLE "stats_monthly" (
  "kind" smallint NOT NULL,
  "month" date NOT NULL,
  "key" uuid NOT NULL,
  "is_bot" boolean NOT NULL,
  "count" integer NOT NULL,
  "chars" bigint NOT NULL,
  PRIMARY KEY ("kind", "month", "key", "is_bot") INCLUDE ("count", "chars")
);
CREATE INDEX "stats_monthly_key_idx" ON "stats_monthly" ("key", "kind", "month") INCLUDE ("is_bot", "count", "chars");

-- 1時間ごとの全体集計。hour はUTCで、日・月・曜日・時刻の集計はすべてここから求める。
CREATE TABLE "stats_hourly" (
  "hour" timestamp NOT NULL,
  "is_bot" boolean NOT NULL,
  "messages" integer NOT NULL,
  "chars" bigint NOT NULL,
  "stamps" integer NOT NULL,
  PRIMARY KEY ("hour", "is_bot") INCLUDE ("messages", "chars", "stamps")
);

-- 投稿された月ごとの、リアクションが多い投稿の上位。with_bots はBotを含めて数えたかを表す。
-- 投稿は1つの月にしか属さないため、月をまたぐ上位も、各月の上位を合わせれば正確に求まる。
CREATE TABLE "stats_top_posts" (
  "month" date NOT NULL,
  "with_bots" boolean NOT NULL,
  "message_id" uuid NOT NULL,
  "count" integer NOT NULL,
  PRIMARY KEY ("month", "with_bots", "message_id") INCLUDE ("count")
);

-- 集計の版と最終同期時刻。版が変わると、すべてのプロセスがキャッシュを捨てる。
CREATE TABLE "app_state" (
  "key" text PRIMARY KEY,
  "value" text NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
