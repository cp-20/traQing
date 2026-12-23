# デプロイ

`ghcr.io/cp-20/traq-ing` の1つのイメージで、画面・API・取り込みのすべてが動く。必要なものはPostgreSQL 16だけ。

## 環境変数

| 名前                       | 必須 | 内容                                                                        |
| -------------------------- | ---- | --------------------------------------------------------------------------- |
| `DATABASE_URL`             | ○    | PostgreSQLの接続先                                                          |
| `TRAQ_TOKEN`               | ○    | 投稿を取り込むBotのアクセストークン                                         |
| `TRAQ_AUTH_CLIENT_ID`      | ○    | traQのOAuthクライアントのID。リダイレクト先は `<公開URL>/api/auth/callback` |
| `PORT`                     |      | 待ち受けるポート。既定は8080                                                |
| `SYNC_INTERVAL_MINUTES`    |      | 新しい投稿を取り込む間隔。既定は10。0にすると、サーバーの中では取り込まない |
| `RELATIONS_INTERVAL_HOURS` |      | グループ・タグ・購読を取り込む間隔。既定は24                                |

## 状態の確認

| パス       | 200を返すとき                                                     |
| ---------- | ----------------------------------------------------------------- |
| `/healthz` | プロセスが動いている                                              |
| `/readyz`  | データベースの移行と集計が済み、画面を返せる。それまでは503を返す |

新しいPodが `/readyz` で200を返すまで古いPodを残せば、移行の間も画面は止まらない。

## リリース

mainに取り込むと、CIが次の順に進める。人の操作はいらない。

1. イメージを作る。
2. そのイメージから取り出した実行ファイルに対して、e2eと性能のテストを流す。
3. すべて成功したら、試したイメージそのものを `ghcr.io/cp-20/traq-ing:<バージョン>` として公開し、GitHubのReleaseを作る。

バージョンは、最新のタグのパッチを1つ上げたものになる。マイナーやメジャーを上げるときは、`package.json` の `version` を書き換えてmainに取り込む。文書やテストだけの変更では公開しない。

asterion-manifestのRenovateはパッチの更新を自動で取り込むので、公開したものはそのまま本番に届く。

### 依存パッケージの更新

Renovateが、公開から3日たった更新をプルリクエストにし、CIがすべて成功したら取り込む。自動で取り込まないのは、利用者に届くパッケージのメジャー更新だけ。PostgreSQLのメジャー更新は、本番に合わせるため提案しない。

イメージのダイジェストやロックファイルの更新には公開日時がないので、CIの成功だけで取り込む (`minimumReleaseAgeBehaviour`)。ロックファイルに入る間接の依存は、`bunfig.toml` の `minimumReleaseAge` で3日待つ。脆弱性の修正が公開から3日以内で、Bunに断られたときは、プルリクエストのチェックボックスでやり直す。

### 最初に1度だけ必要な設定

- [Renovate](https://github.com/apps/renovate) を、このリポジトリでも有効にする。
- 最初の公開のあと、GitHubのパッケージの設定で `traq-ing` を公開にする。新しいパッケージは非公開で作られるため、このままだと本番から取得できない。
- 必要なら、mainのブランチ保護で「すべて成功」を必須にする。Renovateは保護がなくてもCIの成功を待つ。

## 1.xからの移行

データベースはそのまま使える。起動時に索引と集計表を作るので、最初の起動だけ、データの量に応じて数分から20分ほどかかる。

索引を作る間は、投稿とスタンプの表に書き込めない。1.xの画面からの読み取りは続けられる。

### マニフェストの変更

- 消すもの: `traq-ing-server` と `traq-ing-client` のDeployment、`traq-ing-server` のService、`update-messages`・`update-statistics` のCronJob、証明書のための上書き (`host-ca.yaml`、`bun-ca-preload.js` とそのテスト)
- 使わなくなる環境変数: `SECRET_KEY`、`SERVER_URL`、`SERVER_ORIGIN`
- 足すもの: 次のDeploymentとService

Serviceの名前は `traq-ing-client` のまま残すと、Cloudflare Tunnelの設定を変えずに済む。

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: traq-ing
  namespace: traq-ing
spec:
  replicas: 1
  # 最初の移行に時間がかかっても、失敗とみなさない。
  progressDeadlineSeconds: 1800
  strategy:
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  selector:
    matchLabels:
      app: traq-ing
  template:
    metadata:
      labels:
        app: traq-ing
    spec:
      containers:
        - name: traq-ing
          image: ghcr.io/cp-20/traq-ing:2.0.0
          ports:
            - containerPort: 8080
          readinessProbe:
            httpGet: { path: /readyz, port: 8080 }
            periodSeconds: 2
          livenessProbe:
            httpGet: { path: /healthz, port: 8080 }
          resources:
            requests: { memory: 128Mi, cpu: 100m }
            limits: { memory: 1Gi, cpu: '2' }
          securityContext:
            readOnlyRootFilesystem: true
            allowPrivilegeEscalation: false
          env:
            - name: TRAQ_AUTH_CLIENT_ID
              valueFrom: { secretKeyRef: { name: traq-ing-key, key: traq_auth_client_id_prod } }
            - name: TRAQ_TOKEN
              valueFrom: { secretKeyRef: { name: traq-ing-key, key: traq_token } }
            - name: DATABASE_PASSWORD
              valueFrom: { secretKeyRef: { name: traq-ing-key, key: database_password } }
            - name: DATABASE_URL
              value: postgres://traqing:$(DATABASE_PASSWORD)@postgresql-headless.postgresql.svc.cluster.local:5432/traqing
---
apiVersion: v1
kind: Service
metadata:
  name: traq-ing-client
  namespace: traq-ing
spec:
  selector:
    app: traq-ing
  ports:
    - port: 80
      targetPort: 8080
```

ArgoCDが古いDeploymentを先に消すと、移行の間は画面が止まる。止めたくなければ、足す変更を先に反映し、`/readyz` が200になってから消す変更を反映する。

証明書のための上書きは、Bun 1.3.14が失効した中間証明書を受け入れてしまうことへの対策だった。Bun 1.5.0は、確認用の2つのサイト (`dv-g3b-emudhra` と `dv-g3b-aaa-emudhra` の `.we-have-a-problem.com`) への接続を既定の設定で拒否するので、もう必要ない。

### 移行したあと

1.xは投稿の編集とスタンプの取り消しを反映していなかった。過去の分も正しくするには、すべての投稿を1度取り直す。サーバーを動かしたまま実行できる。

```sh
kubectl exec -n traq-ing deploy/traq-ing -- ./traqing sync --all
```

### 1.xに戻すとき

1.xが使う表と関数は残してあるので、イメージを戻せば動く。ただし、2.0の間に増えた分は1.xの集計表に入っていないので、`bun run run:rebuild-ranking-summaries` で作り直す。戻す必要がないと分かったら、次のリリースで古い表を消す。

## 空のデータベースから始めるとき

`./traqing sync --all` で全期間を取り込んだ後、索引を1度作り直す。新しい月から順に入れるので、索引の半分近くが空いたまま残り、件数の多いユーザーやスタンプの画面が数倍遅くなるため。動かしたまま実行でき、本番と同じ量では数分かかる。1.xから移行したときは、移行で索引を作るので要らない。

```sql
REINDEX TABLE CONCURRENTLY messages;
REINDEX TABLE CONCURRENTLY message_stamps;
```

## PostgreSQLの設定

既定の `shared_buffers` (128MB) は索引の大きさに対して小さい。メモリーの上限が2Giの今の構成では、次の値を勧める。

| 設定                   | 値     | 理由                                                       |
| ---------------------- | ------ | ---------------------------------------------------------- |
| `shared_buffers`       | 512MB  | よく使う索引をメモリーに置く。上限の4分の1が目安           |
| `effective_cache_size` | 1536MB | OSのキャッシュも含めて使える量を伝え、索引を選びやすくする |

実行計画に関わる `random_page_cost`・`jit`・`plan_cache_mode` は、アプリが接続ごとに指定する ([client.ts](../src/server/db/client.ts))。サーバー側の設定は要らない。
