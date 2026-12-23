import { expect, test } from 'bun:test';
import { readdirSync } from 'node:fs';
import { recreateDatabase } from '../support/database';
import { runCli } from './setup';

const files = readdirSync('migrations')
  .filter((name) => name.endsWith('.sql'))
  .sort();
const legacy = files.filter((name) => name < '0012');

const applied = async (sql: Bun.SQL) => {
  const rows: { name: string }[] = await sql`SELECT name FROM schema_migrations ORDER BY name`;
  return rows.map(({ name }) => name);
};

test('空のデータベースにすべての移行を適用し、2回目は何もしない', async () => {
  const url = await recreateDatabase('traqing_test_migrate_new');
  const env = { DATABASE_URL: url };
  // 2つ同時に起動しても、1つずつ順番に進む。
  const results = await Promise.all([runCli(['migrate'], env), runCli(['migrate'], env)]);
  expect(results.map(({ code }) => code)).toEqual([0, 0]);
  expect(results.map(({ output }) => output.split('適用しました').length - 1).sort()).toEqual([0, files.length].sort());
  await using sql = new Bun.SQL(url);
  expect(await applied(sql)).toEqual(files);
});

test('大きな表には、使っている索引だけを残す', async () => {
  // 索引は、1つ増えるごとに同期が遅くなり、数百MBを占める。増減したら、使い道を確かめてからここを直す。
  await using sql = new Bun.SQL(await recreateDatabase('traqing_test_migrate_indexes'));
  for (const name of files) await sql.unsafe(await Bun.file(`migrations/${name}`).text()).simple();
  const rows: { name: string }[] = await sql`
    SELECT indexname AS name FROM pg_indexes WHERE tablename IN ('messages', 'message_stamps') ORDER BY 1`;
  expect(rows.map(({ name }) => name)).toEqual([
    'message_stamps_channel_time_idx',
    'message_stamps_created_at_idx',
    'message_stamps_message_id_idx',
    'message_stamps_message_user_time_idx',
    'message_stamps_stamp_time_idx',
    'message_stamps_user_id_stamp_id_message_id_pk',
    'message_stamps_user_time_idx',
    'messages_channel_time_idx',
    'messages_created_at_idx',
    'messages_pkey',
    'messages_user_time_idx',
  ]);
});

test('1.xで使っていたデータベースには、足りない移行だけを適用する', async () => {
  const url = await recreateDatabase('traqing_test_migrate_old');
  await using sql = new Bun.SQL(url);
  for (const name of legacy) await sql.unsafe(await Bun.file(`migrations/${name}`).text()).simple();
  await sql
    .unsafe(
      `CREATE SCHEMA drizzle;
    CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint);
    INSERT INTO drizzle.__drizzle_migrations (hash, created_at) SELECT 'x', n FROM generate_series(1, ${legacy.length}) AS n;
    INSERT INTO messages (id, user_id, channel_id, content, created_at, pinned, is_bot)
      VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), '前からある投稿', now(), false, false)`,
    )
    .simple();
  const { code, output } = await runCli(['migrate'], { DATABASE_URL: url });
  expect([code, output.split('適用しました').length - 1]).toEqual([0, files.length - legacy.length]);
  expect(await applied(sql)).toEqual(files);
  // データは残る。
  const [row] = await sql`SELECT count(*)::int AS count FROM messages`;
  expect(row.count).toBe(1);
});

test('接続できないときは、理由を出して失敗で終わる', async () => {
  const { code, output } = await runCli(['migrate'], { DATABASE_URL: 'postgres://nobody:x@127.0.0.1:1/none' });
  expect(code).not.toBe(0);
  expect(output.length).toBeGreaterThan(0);
}, 20_000);
