CREATE TABLE "channel_messages_ranking_summary" (
	"channel_id" uuid PRIMARY KEY NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "channel_stamps_ranking_summary" (
	"channel_id" uuid PRIMARY KEY NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "gave_message_stamps_ranking_summary" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages_monthly_timeline_summary" (
	"month" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages_ranking_summary" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "received_message_stamps_ranking_summary" (
	"message_user_id" uuid PRIMARY KEY NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stamp_ranking_summary" (
	"stamp_id" uuid PRIMARY KEY NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
INSERT INTO "channel_messages_ranking_summary" ("channel_id", "count")
SELECT "channel_id", COUNT(*)::integer
FROM "messages"
GROUP BY "channel_id";
--> statement-breakpoint
INSERT INTO "messages_ranking_summary" ("user_id", "count")
SELECT "user_id", COUNT(*)::integer
FROM "messages"
GROUP BY "user_id";
--> statement-breakpoint
INSERT INTO "messages_monthly_timeline_summary" ("month", "count")
SELECT TO_CHAR("created_at", 'YYYY-MM'), COUNT(*)::integer
FROM "messages"
GROUP BY TO_CHAR("created_at", 'YYYY-MM');
--> statement-breakpoint
INSERT INTO "stamp_ranking_summary" ("stamp_id", "count")
SELECT "stamp_id", COUNT(*)::integer
FROM "message_stamps"
GROUP BY "stamp_id";
--> statement-breakpoint
INSERT INTO "channel_stamps_ranking_summary" ("channel_id", "count")
SELECT "channel_id", COUNT(*)::integer
FROM "message_stamps"
GROUP BY "channel_id";
--> statement-breakpoint
INSERT INTO "gave_message_stamps_ranking_summary" ("user_id", "count")
SELECT "user_id", COUNT(*)::integer
FROM "message_stamps"
GROUP BY "user_id";
--> statement-breakpoint
INSERT INTO "received_message_stamps_ranking_summary" ("message_user_id", "count")
SELECT "message_user_id", COUNT(*)::integer
FROM "message_stamps"
GROUP BY "message_user_id";
--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."channel_messages_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."channel_stamps_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."gave_message_stamps_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."messages_monthly_timeline";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."messages_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."received_message_stamps_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."stamp_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."stamp_relations";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."yearly_channel_message_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."yearly_gave_message_stamp_channels_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."yearly_gave_message_stamps_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."yearly_message_length_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."yearly_messages_ranking";--> statement-breakpoint
DROP MATERIALIZED VIEW "public"."yearly_received_message_stamps_ranking";--> statement-breakpoint
CREATE INDEX "ch_msg_rank_sum_count_idx" ON "channel_messages_ranking_summary" USING btree ("count");--> statement-breakpoint
CREATE INDEX "ch_stamp_rank_sum_count_idx" ON "channel_stamps_ranking_summary" USING btree ("count");--> statement-breakpoint
CREATE INDEX "gave_stamp_rank_sum_count_idx" ON "gave_message_stamps_ranking_summary" USING btree ("count");--> statement-breakpoint
CREATE INDEX "msg_rank_sum_count_idx" ON "messages_ranking_summary" USING btree ("count");--> statement-breakpoint
CREATE INDEX "recv_stamp_rank_sum_count_idx" ON "received_message_stamps_ranking_summary" USING btree ("count");--> statement-breakpoint
CREATE INDEX "stamp_rank_sum_count_idx" ON "stamp_ranking_summary" USING btree ("count");
