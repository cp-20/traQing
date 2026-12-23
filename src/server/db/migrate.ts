import { readdirSync } from 'node:fs';
import type { Executor } from './client';
import { sql } from './client';

// 実行ファイルに埋め込まず、作業ディレクトリに置いたものを読む。
const directory = 'migrations';
const lockId = 7_214_001;

const tableExists = async (tx: Executor, name: string) => {
  const [row] = await tx`SELECT to_regclass(${name}) IS NOT NULL AS found`;
  return row.found as boolean;
};

// 1.xはdrizzleで移行を管理していた。適用済みの件数を引き継ぎ、同じ移行を2度流さない。
const adoptDrizzleHistory = async (tx: Executor, files: string[]) => {
  if (!(await tableExists(tx, 'drizzle.__drizzle_migrations'))) return;
  const [row] = await tx`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`;
  const applied = files.slice(0, row.count).map((name) => ({ name }));
  if (applied.length > 0) await tx`INSERT INTO schema_migrations ${sql(applied)}`;
};

// 複数のプロセスが同時に起動しても、1つだけが移行を流し、残りは終わるまで待つ。
export const migrate = async (log: (message: string) => void = console.log) => {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${lockId})`;
    if (!(await tableExists(tx, 'schema_migrations'))) {
      await tx`CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
      await adoptDrizzleHistory(tx, files);
    }
    const rows: { name: string }[] = await tx`SELECT name FROM schema_migrations`;
    const applied = new Set(rows.map((row) => row.name));
    await tx`SET LOCAL maintenance_work_mem = '256MB'`;
    for (const name of files.filter((file) => !applied.has(file))) {
      const startedAt = performance.now();
      await tx.unsafe(await Bun.file(`${directory}/${name}`).text()).simple();
      await tx`INSERT INTO schema_migrations (name) VALUES (${name})`;
      log(`移行 ${name} を適用しました (${Math.round(performance.now() - startedAt)}ms)`);
    }
  });
};
