# traQing

![traQing](./public/og.png)

[traQ](https://github.com/traPtitech/traQ) の投稿とスタンプを集計するダッシュボード。1つのコンテナが、画面・API・traQからの取り込みをすべて受け持つ。

## 手元で動かす

[Bun](https://bun.sh/) 1.5.0とDockerを使う。

```sh
cp .env.example .env     # traQのOAuthクライアントとBotのトークンを書き込む
docker compose up -d db  # PostgreSQL
bun install
bun dev                  # http://localhost:8080
```

起動すると、データベースの移行とtraQからの取り込みが始まる。すべての投稿を取り込むには、一度だけ `bun src/server/main.ts sync --all` を実行する。

## テスト

| コマンド           | 確かめること                                                 | 必要なもの                    |
| ------------------ | ------------------------------------------------------------ | ----------------------------- |
| `bun run verify`   | 整形・Lint・型・ユニットテスト                               | なし                          |
| `bun run test:db`  | 移行、取り込み、すべての集計を生データの数え直しと比べた結果 | `TEST_DATABASE_URL`           |
| `bun run test:e2e` | 全画面の表示と操作、障害時の動作、性能の予算                 | `TEST_DATABASE_URL`、Chromium |

`TEST_DATABASE_URL` には、データベースを作れる権限のある接続先を指定する。テストは専用のデータベースを作り、traQの代わりに [偽のtraQ](./tests/support/serve.ts) を使う。

```sh
bunx playwright install --only-shell chromium
export TEST_DATABASE_URL=postgres://user:password@localhost:5555/postgres
bun run test:db && bun run test:e2e
```

ビルドした実行ファイルを試すときは、`bun run build` のあとに `E2E_APP=./dist/traqing bun run test:e2e` とする。

## 外部から使うAPI

`Authorization: Bearer <traQのトークン>` を付けて呼び出す。引数は画面の「プレイグラウンド」で組み立てられる。

| パス                | 返すもの                                       |
| ------------------- | ---------------------------------------------- |
| `GET /api/messages` | 投稿の件数や文字数を、指定した軸でまとめたもの |
| `GET /api/stamps`   | スタンプの件数を、指定した軸でまとめたもの     |

受け取る引数は [params.ts](./src/server/http/params.ts) の `rawFields` にある。

## ドキュメント

- [設計](./docs/architecture.md): 処理の流れ、データの持ち方、テストの考え方
- [集計の定義](./docs/statistics.md): 期間・Bot・件数の数え方
- [性能](./docs/performance.md): 計測した結果と、速さを保つ仕組み
- [デプロイ](./docs/deployment.md): 環境変数、リリース、1.xからの移行
- [画面のデザイン](./DESIGN.md)
