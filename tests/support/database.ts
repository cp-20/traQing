// テスト用のデータベースを作り直し、その接続先を返す。
const server = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/postgres';

export const recreateDatabase = async (name: string) => {
  const sql = new Bun.SQL(server);
  await sql.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await sql.unsafe(`CREATE DATABASE "${name}"`);
  await sql.close();
  const url = new URL(server);
  url.pathname = `/${name}`;
  return url.href;
};
