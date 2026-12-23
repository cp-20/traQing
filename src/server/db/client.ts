import { SQL } from 'bun';
import { config } from '../config';

export const sql = new SQL({
  url: config.databaseUrl.replace(/^postgres\w*:/, 'postgres:'),
  max: 8,
  connection: {
    application_name: 'traqing',
    // 期間の幅によって最適な実行計画が大きく変わる。値を見ずに作った計画を使い回さない。
    plan_cache_mode: 'force_custom_plan',
    // 長くても数百ミリ秒の集計では、実行時コンパイルの準備のほうが高くつく。
    jit: 'off',
    // 既定の4は回転するディスク向けで、1か月分を数えるにも表全体を読む計画になる。SSDでは離れた場所の読み取りも速い。
    random_page_cost: '1.1',
  },
});

export type Sql = typeof sql;
type Transaction = Bun.TransactionSQL;
export type Executor = Sql | Transaction;
export type Fragment = SQL.Query<unknown>;

export const closeDatabase = () => sql.close({ timeout: 5 });
