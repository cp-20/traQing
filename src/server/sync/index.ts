import { HOUR } from '@/shared/time';
import { config } from '../config';
import { sql } from '../db/client';
import { allMonths, publishState, putState, readState, rebuildMonths } from '../db/rollup';
import { lookback, syncMessages } from './messages';
import { syncRelations } from './relations';

const locks = { messages: 7_214_002, relations: 7_214_003 };
const log = (message: string) => console.log(`[sync] ${message}`);

// 複数のプロセスが同時に同期しないようにする。取れなければ何もせずfalseを返す。
const exclusively = async (lockId: number, task: () => Promise<void>): Promise<boolean> => {
  const connection = await sql.reserve();
  try {
    const [row] = await connection`SELECT pg_try_advisory_lock(${lockId}) AS locked`;
    if (!row.locked) return false;
    try {
      await task();
    } finally {
      await connection`SELECT pg_advisory_unlock(${lockId})`;
    }
    return true;
  } finally {
    await connection.release();
  }
};

export const rebuildAll = () =>
  exclusively(locks.messages, async () => {
    const months = await allMonths();
    log(`${months.length}か月分の集計を作ります`);
    await rebuildMonths(months, log);
    const state = await readState();
    const [row] = await sql`SELECT max(created_at) AS last FROM messages`;
    await publishState(state?.syncedAt ?? (row.last ? +row.last : Date.now()));
  });

export type SyncScope = 'recent' | 'deep' | 'all';

export const syncOnce = (scope: SyncScope, before?: number) =>
  exclusively(locks.messages, async () => {
    const startedAt = Date.now();
    const [row] = await sql`SELECT max(created_at) AS last FROM messages`;
    // 止まっていた間の投稿も取り込めるよう、最後に取り込んだ投稿を基準にさかのぼる。
    const after = scope === 'all' || !row.last ? undefined : +row.last - lookback[scope];
    const months = await syncMessages({ after, before, log });
    await rebuildMonths(months, log);
    await publishState(startedAt);
  });

export const syncRelationsOnce = () =>
  exclusively(locks.relations, async () => {
    await syncRelations(log);
    await putState(sql, 'relations_synced_at', String(Date.now()));
  });

const report = (error: unknown) => console.error('[sync] 同期に失敗しました。次の回でやり直します', error);

// 定期的に同期する。失敗しても次の回でやり直し、サーバーは止めない。
export const startScheduler = () => {
  const interval = config.syncIntervalMinutes * 60_000;
  if (interval <= 0) return () => undefined;
  let stopped = false;
  let deepAt = 0;
  let timer: ReturnType<typeof setTimeout>;

  const relationsDue = async () => {
    const [row] = await sql`SELECT value FROM app_state WHERE key = 'relations_synced_at'`;
    return Date.now() - Number(row?.value ?? 0) >= config.relationsIntervalHours * HOUR;
  };

  const run = async () => {
    try {
      const deep = Date.now() - deepAt >= HOUR;
      if (await syncOnce(deep ? 'deep' : 'recent')) {
        if (deep) deepAt = Date.now();
      }
      // 件数が多く10分ほどかかるため、投稿の同期を待たせない。
      if (await relationsDue()) syncRelationsOnce().catch(report);
    } catch (error) {
      report(error);
    }
    if (!stopped) timer = setTimeout(run, interval);
  };
  timer = setTimeout(run, 1000);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
};
