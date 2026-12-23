import { afterAll, setDefaultTimeout } from 'bun:test';
import { recreateDatabase } from '../support/database';
import { type FakeTraq, startFakeTraq } from '../support/fake-traq';
import { createWorld, type World } from '../support/world';

// データベースの作り直しには、混んでいると数秒かかる。
setDefaultTimeout(30_000);

// 2026-12-20 15:30 (日本時間)。
export const now = Date.UTC(2026, 11, 20, 6, 30);

export const runCli = async (args: string[], env: Record<string, string>) => {
  const child = Bun.spawn(['bun', 'src/server/main.ts', ...args], {
    env: { ...process.env, SYNC_INTERVAL_MINUTES: '0', ...env },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const read = (stream: ReadableStream) => new Response(stream).text();
  const [output, error, code] = await Promise.all([read(child.stdout), read(child.stderr), child.exited]);
  return { code, output: output + error };
};

// 環境変数はモジュールを読み込んだときに使われるので、サーバーのコードはこの関数を呼んだあとで読み込む。
export const prepare = async (name: string, world: World = createWorld({ now, size: 1200, days: 430 })) => {
  const databaseUrl = await recreateDatabase(`traqing_test_${name}`);
  const fake: FakeTraq = startFakeTraq(world);
  const env = {
    DATABASE_URL: databaseUrl,
    TRAQ_ORIGIN: fake.origin,
    IMAGE_ORIGIN: fake.imageOrigin,
    TRAQ_TOKEN: 'bot-token',
    TRAQ_AUTH_CLIENT_ID: 'client',
  };
  Object.assign(process.env, env);
  const { migrate } = await import('@/server/db/migrate');
  const { sql } = await import('@/server/db/client');
  await migrate(() => undefined);
  afterAll(async () => {
    await sql.close({ timeout: 1 });
    await fake.stop();
  });
  return { sql, fake, world, env };
};
