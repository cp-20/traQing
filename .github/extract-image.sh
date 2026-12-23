#!/bin/bash
# イメージから、実行ファイルと画面のファイルをdist/に取り出す。使い方: extract-image.sh <イメージのtar>
set -euo pipefail
docker load --input "$1"
container=$(docker create traqing:ci)
mkdir -p dist
docker cp "$container:/app/traqing" dist/traqing
docker cp "$container:/app/dist/client" dist/client
docker rm "$container" >/dev/null
