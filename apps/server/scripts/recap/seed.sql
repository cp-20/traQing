-- 2023年と2024年。個人の投稿・リアクションを多めにした再現可能な分布。
SELECT setseed(0.42);
INSERT INTO messages (id, user_id, channel_id, content, created_at, pinned, is_bot)
SELECT md5('message' || n)::uuid,
       CASE WHEN n % 80 = 0 THEN '00000000-0000-4000-8000-000000000001'::uuid
            ELSE md5('user' || floor(random() * 1200))::uuid END,
       md5('channel' || floor(random() ^ 2 * 160))::uuid,
       repeat('メッセージ', 1 + floor(random() * 18)::int),
       timestamp '2023-01-01' + interval '1 minute' * n * 4.38,
       false, false
FROM generate_series(1, 240000) AS n;

INSERT INTO message_stamps (user_id, message_id, message_user_id, stamp_id, channel_id, created_at, count, is_bot, is_bot_message)
SELECT CASE WHEN i = 1 AND random() < 0.02 THEN '00000000-0000-4000-8000-000000000001'::uuid
            ELSE md5('user' || (floor(random() * 600) + 600 * (i - 1)))::uuid END,
       id, user_id, md5('stamp' || floor(random() ^ 2 * 500))::uuid, channel_id,
       created_at + interval '1 minute' * i, i, false, false
FROM messages CROSS JOIN generate_series(1, 2) AS i;

ANALYZE messages;
ANALYZE message_stamps;
