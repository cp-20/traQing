import { gzipSync } from 'node:zlib';
import { $ } from 'bun';
import { buildClient } from './client';

// 使い方: bun scripts/build.ts [--client] [--jit]
//   --client 画面だけをビルドする
//   --jit    事前コンパイル (AOT) をせずに実行ファイルを作る
const args = new Set(process.argv.slice(2));

const kb = (bytes: number) => `${(bytes / 1000).toFixed(1)}KB`;
const { manifest, style } = await buildClient({ production: true });
// 配るのと同じ、brで圧縮済みのファイルの大きさ。
const scripts = (manifest.pages.home ?? []).map((path) => Bun.file(`dist/client/public${path}.br`).size);
console.log(
  `圧縮後の大きさ: CSS ${kb(gzipSync(style).length)}、ホーム画面のスクリプト ${kb(scripts.reduce((sum, size) => sum + size, 0))}`,
);

if (!args.has('--client')) {
  const mode = args.has('--jit') ? [] : ['--aot'];
  await $`bun build --compile ${mode} --minify --define process.env.NODE_ENV='"production"' src/server/main.ts --outfile dist/traqing`;
}
