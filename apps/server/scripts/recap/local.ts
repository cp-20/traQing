export const benchmarkUserId = '00000000-0000-4000-8000-000000000001';

// 実データには接続せず、traQ の認証だけをスタブに差し替えて実際のルートを通す。
export const openLocalServer = async (database: 'recap_test' | 'recap_bench') => {
  const url = new URL(process.env.RECAP_DATABASE_URL ?? 'about:blank');
  if (url.protocol !== 'postgres:' || url.hostname !== '127.0.0.1' || url.pathname !== `/${database}` || url.search) {
    throw new Error(`Set RECAP_DATABASE_URL to postgres://...@127.0.0.1:PORT/${database}`);
  }
  Object.assign(process.env, {
    DATABASE_URL: url.href,
    SECRET_KEY: 'test',
    TRAQ_TOKEN: 'test',
    TRAQ_AUTH_CLIENT_ID: 'test',
  });
  const { api } = await import('../../src/traQ/api');
  Object.assign(api.users, { getMe: async () => ({ ok: true, data: { name: 'recap' } }) });
  // DBの初期化はapps/serverからの相対パスでマイグレーションを探す。
  const cwd = process.cwd();
  process.chdir(`${import.meta.dir}/../..`);
  const { default: app } = await import('../../src/index').finally(() => process.chdir(cwd));
  const { forgotCaches } = await import('../../src/gateway');
  const { closeDatabase } = await import('@traq-ing/database');
  const sql = new Bun.SQL(url.href);

  const request = (path: string, init?: { method: string; headers: Record<string, string> }) =>
    app.fetch(
      new Request(`http://localhost${path}`, {
        method: init?.method,
        headers: { Authorization: 'Bearer test', ...init?.headers },
      }),
    );

  return { request, sql, forgotCaches, close: () => Promise.all([sql.close(), closeDatabase()]) };
};
