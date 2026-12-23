import { closeDatabase } from './db/client';
import { deleteOldMetrics, flushMetrics } from './db/metrics';
import { migrate } from './db/migrate';
import { listen, openRoutes } from './http/server';
import { onDataChange, refreshState, watchState } from './state';
import { rebuildAll, startScheduler, syncOnce, syncRelationsOnce } from './sync';
import { warm } from './views';

const DAY = 24 * 60 * 60_000;

const warmUp = () => {
  warm().catch((error) => console.error('[warm] 集計を先に済ませられませんでした', error));
};

const cleanUp = () => {
  deleteOldMetrics().catch((error) => console.error('[metrics] 古い計測値を消せませんでした', error));
};

const serve = async () => {
  const server = listen();
  console.log(`[http] ${server.url} で待ち受けています`);
  await migrate();
  await watchState();
  // 2.0に上げた直後は集計がまだない。ほかのプロセスが作っている間は、終わるのを待つ。
  while (!(await refreshState())) {
    if (!(await rebuildAll())) await Bun.sleep(3000);
  }
  openRoutes(server);
  console.log('[http] 準備ができました');
  warmUp();
  onDataChange(warmUp);
  const stopScheduler = startScheduler();
  cleanUp();
  const cleaner = setInterval(cleanUp, DAY);

  const shutdown = async (signal: string) => {
    console.log(`[http] ${signal} を受け取りました。処理中の応答を待って終了します`);
    stopScheduler();
    clearInterval(cleaner);
    await Promise.race([server.stop(), Bun.sleep(10_000)]);
    await flushMetrics().catch(() => undefined);
    await closeDatabase();
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
};

const usage = `使い方: traqing <コマンド>

  serve                     サーバーを起動する (移行と定期的な同期を含む)
  migrate                   データベースの移行だけを行う
  sync [--deep]             最近の投稿を取り込む。--deepは過去1週間分を取り直す
  sync --all [--before 日時] すべての投稿を取り直す
  relations                 グループ、タグ、購読などを取り込む
  rebuild                   集計をすべて作り直す`;

const once = async (task: () => Promise<boolean>) => {
  await migrate();
  if (!(await task())) throw new Error('ほかのプロセスが同期しています');
};

const commands: Record<string, (args: string[]) => Promise<void>> = {
  serve,
  migrate: () => migrate(),
  relations: () => once(syncRelationsOnce),
  rebuild: () => once(rebuildAll),
  sync: (args) => {
    const at = args.indexOf('--before');
    const before = at === -1 ? undefined : Date.parse(args[at + 1] ?? '');
    if (before !== undefined && Number.isNaN(before)) throw new Error('--before には日時を指定してください');
    return once(() => syncOnce(args.includes('--all') ? 'all' : args.includes('--deep') ? 'deep' : 'recent', before));
  },
};

export const main = async ([name = 'serve', ...args]: string[]) => {
  const command = commands[name];
  if (!command) {
    console.error(usage);
    process.exit(name === 'help' || name === '--help' ? 0 : 2);
  }
  try {
    await command(args);
    if (name === 'serve') return;
    await closeDatabase();
    process.exit(0);
  } catch (error) {
    console.error(error);
    process.exit(1);
  }
};

if (import.meta.main) void main(process.argv.slice(2));
