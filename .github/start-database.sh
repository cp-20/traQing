#!/bin/bash
# テスト用のPostgreSQLを起動する。データは残さないので、ディスクへの同期を省いて速くする。
set -euo pipefail
docker run -d --name database -p 5432:5432 -e POSTGRES_PASSWORD=postgres --shm-size 256m \
  postgres:16-alpine -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c max_connections=300
for _ in $(seq 60); do
  # 初期化の間だけ動く仮のサーバーは、TCPでは待ち受けない。
  docker exec database pg_isready -q -h 127.0.0.1 -U postgres && exit 0
  sleep 0.5
done
docker logs database
exit 1
