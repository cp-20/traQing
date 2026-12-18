# 個人recapの集計と表示時間

`/your-recap/2024` から個人ページに移動し、投稿数、文字数、つけたリアクション数、もらったリアクション数が確定するまでを計測した。
比較対象は変更前の `698349f` と、このブランチのビルドである。
ローカルの合成データを使った結果で、本番の応答時間は未計測である。

## ブラウザでの初期表示

| 指標 | 変更前 | 変更後 |
| --- | ---: | ---: |
| 4つの合計値が確定するまでの中央値 | 3,002.9ms | 423.4ms |
| スクロール前のAPIリクエスト数 | 48件 | 5件 |

確定するまでの時間は85.9%短くなった。ブラウザのナビゲーション開始から、画面上の4つの合計値がすべて最終値になるまでの経過時間を計測した。
旧画面では約2秒のカウントアップが終わると順位欄が現れるため、4つ目の順位欄がDOMに入った時点を使った。
新画面は集計結果を受け取るとそのまま最終値を表示する。
本文や画像の読み込み完了は待っていない。
同じ手順でもう一度計測したときの中央値は、変更前が2,907.6ms、変更後が404.4msだった。

変更前の48件は集計33件、投稿本文10件、ログイン情報や各種一覧5件だった。
変更後の5件は個人集計1件と、本人、ユーザー、チャンネル、スタンプの情報を取得する4件だった。
注目の投稿に近づくと上位3件の本文とグループ一覧を取得し、残りは展開時に取得する。

## 集計APIの比較

| 画面の状態 | 集計リクエスト数 | キャッシュなし | キャッシュあり | JSON合計 |
| --- | ---: | ---: | ---: | ---: |
| 変更前 | 33件 | 660.81ms | 11.52ms | 452,708バイト |
| 変更後の通常表示 | 1件 | 22.15ms | 0.62ms | 4,308バイト |
| 変更後に全体順位と平均比も取得 | 2件 | 446.55ms | 1.82ms | 6,128バイト |

通常表示での集計時間はキャッシュなしで96.6%短くなった。
全体比較まで取得した場合も、2回のリクエストを順に実行した合計で32.4%短くなった。
同じDBで再計測すると、キャッシュなしの中央値は変更前が664.96ms、通常表示が22.21ms、全体比較込みが371.90msだった。

変更前は、個人の順位を表示するために4種類の全員分の集計を取得し、チャンネルごとの投稿者アイコンにも20件の追加集計が必要だった。
注目の投稿はスタンプ一覧の読み込み後にもう一度取得していた。
並行して実行した処理のうち最も時間がかかったのはスタンプの平均計算 (中央値660.38ms) で、サーバーがユーザーとスタンプの組ごとにDBから行を取得して平均を計算していた。

変更後の `/recap` は対象ユーザーと期間を先に絞り、PostgreSQLの `GROUPING SETS` で日別、時間帯別、チャンネル別などの件数をまとめて求める。
前年の合計や注目の投稿も並行して取得する。
`/recap/comparison` は「全体順位」または「平均比順」を選んだときに取得し、DBで求めた年ごとの集計をユーザー間で共有する。
`/recap/highlights` はスタンプで絞り込んだときだけ呼び出す。
個人集計と絞り込みはそれぞれ最大256件を60秒、全体比較の元データは最大8年分を300秒キャッシュする。既存の `DELETE /caches` が成功すると、3種類とも期限を待たずに破棄する。

## 集計の定義

- 期間は日本時間の1月1日0時以上、翌年の1月1日0時未満とする。旧画面の年指定はUTCのため、年境界の値は一致しない場合がある。
- 投稿数は投稿日時、リアクション数と注目の投稿はスタンプをつけた日時で集計する。既存のランキングと同じく、同じ人が同じ投稿に同じスタンプを連打しても1件と数える。
- 前年差は通年同士で計算する。進行中の年は前年通年の件数を併記する。全体順位では同数を同順位とする。
- スタンプの平均比は、各スタンプをその年につけた人、またはもらった人の平均件数を分母にする。旧画面ではもらったスタンプにも、つけた人の平均を使っていた。

## 再現方法

Bun 1.3.14とPostgreSQL 16.16で、2023年から約2年分の投稿24万件とリアクション48万件を生成した。
[データ生成SQL](../apps/server/scripts/recap/seed.sql) で対象の1人に投稿や反応が多くなるようにしている。
以下はリポジトリ直下から実行する。

```sh
bun install --frozen-lockfile
bun run build
container=$(docker run -d --rm -p 127.0.0.1::5432 -e TZ=Asia/Tokyo \
  -e POSTGRES_USER=recap -e POSTGRES_PASSWORD=recap -e POSTGRES_DB=recap_test \
  --shm-size=256m postgres:16-alpine)
until docker exec "$container" pg_isready -q -h 127.0.0.1 -U recap -d recap_test
do
  sleep 1
done
docker exec "$container" createdb -U recap recap_bench
addr=$(docker port "$container" 5432)
db="postgres://recap:recap@$addr"

RECAP_DATABASE_URL="$db/recap_test" bun test
export RECAP_DATABASE_URL="$db/recap_bench"
bun run apps/server/scripts/recap/benchmark.ts --seed
```

[API計測](../apps/server/scripts/recap/benchmark.ts) は認証をスタブに置き換え、Honoのルートを同一プロセスから呼ぶ。
初回のウォームアップを除き、アプリ側のキャッシュを消した直後とその再読み込みを11組実行し、全応答のJSON解析までの中央値と圧縮前のバイト数を記録する。
PostgreSQLやOSのキャッシュは消していない。
同じDBで再計測するときは `--seed` を外す。

[ブラウザテスト](../apps/client/tests/recap.e2e.ts) は集計に同じDBとAPIを使い、traQのユーザー情報や本文はテストデータに置き換える。
表示時間は幅1440pxのヘッドレスChromiumで、毎回新しいブラウザコンテキストを作り、初回を除く5回の中央値を取る。
旧ビルドを指定しなければ画面と操作のテストだけを行う。

```sh
bun run --cwd apps/client playwright-core install chromium --only-shell
baseline=$(mktemp -d)
git archive 698349f | tar -x -C "$baseline"
(
  cd "$baseline" || exit 1
  bun install --frozen-lockfile
  bun run build
)
RECAP_BASELINE_DIST="$baseline/apps/client/dist" bun run apps/client/tests/recap.e2e.ts
docker stop "$container"
```
