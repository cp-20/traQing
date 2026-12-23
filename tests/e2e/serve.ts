// 偽のtraQから実際に取り込んだデータで、サーバーを動かす。
import { recreateDatabase } from '../support/database';
import { startControl, startDrip } from '../support/serve';

const appPort = Number(process.env.E2E_PORT ?? 18080);
const traqPort = Number(process.env.E2E_TRAQ_PORT ?? 18090);
// ビルドした実行ファイルを試すときは、そのパスを指定する。
const app = process.env.E2E_APP ? [process.env.E2E_APP] : ['bun', 'src/server/main.ts'];

const children: Bun.Subprocess[] = [];
const stop = () => {
  for (const child of children) child.kill();
  process.exit(0);
};
process.once('SIGTERM', stop);
process.once('SIGINT', stop);

const databaseUrl = await recreateDatabase(`traqing_e2e_${appPort}`);
const env = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  PORT: String(appPort),
  TRAQ_ORIGIN: `http://127.0.0.1:${traqPort}`,
  IMAGE_ORIGIN: `http://127.0.0.1:${traqPort}/images`,
  TRAQ_TOKEN: 'bot-token',
  // 偽のtraQは、ここに書かれた場所へ戻す。
  TRAQ_AUTH_CLIENT_ID: `http://127.0.0.1:${appPort}`,
  SYNC_INTERVAL_MINUTES: '0',
};
const spawn = (command: string[]) => {
  const child = Bun.spawn(command, { env, stdout: 'inherit', stderr: 'inherit' });
  children.push(child);
  return child;
};
const run = async (...args: string[]) => {
  if ((await spawn([...app, ...args]).exited) !== 0) throw new Error(`${args.join(' ')} に失敗しました`);
};

startControl(traqPort, databaseUrl);
startDrip(traqPort + 2, `http://127.0.0.1:${appPort}`);
await run('sync', '--all');
await run('relations');
await spawn([...app, 'serve']).exited;
