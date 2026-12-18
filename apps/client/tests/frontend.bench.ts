import assert from 'node:assert/strict';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { cumulativeSeries } from '../src/lib/timeline';

// 全画面分の合計。初期表示だけの転送量は performance.e2e.ts で別途計測する。
const measureAssets = async (directory: string, extension: string) => {
  let raw = 0;
  let gzip = 0;
  for (const path of new Bun.Glob(`assets/*.${extension}`).scanSync({ cwd: directory })) {
    const bytes = await Bun.file(join(directory, path)).bytes();
    raw += bytes.length;
    gzip += gzipSync(bytes).length;
  }
  assert.ok(raw, `${directory} に ${extension} がありません`);
  console.log(extension, 'bytes', raw, 'gzip', gzip);
};

if (process.env.PERF_BASELINE_DIST) {
  console.log('before');
  await measureAssets(process.env.PERF_BASELINE_DIST, 'js');
  await measureAssets(process.env.PERF_BASELINE_DIST, 'css');
}
console.log('after');
const dist = join(import.meta.dir, '../dist');
await measureAssets(dist, 'js');
await measureAssets(dist, 'css');

// 日単位の累積グラフの最大範囲。ff22d46の計算と出力が同じことも確認する。
const series = Array.from({ length: 10 }, (_, i) =>
  Array.from({ length: 90 }, (_, day) => ({
    day: new Date(Date.UTC(2025, 0, day + 1)).toISOString().slice(0, 10),
    count: (day + i) % 8,
  })),
);
const before = () => {
  const labels = [...new Set(series.flatMap((rows) => rows.map((row) => row.day)))].sort((a, b) => a.localeCompare(b));
  const values = series.map((rows) =>
    labels.map((label) => rows.filter((row) => row.day <= label).reduce((sum, row) => sum + row.count, 0)),
  );
  return { labels, values };
};
const after = () => cumulativeSeries(series, (row) => row.day);
assert.deepEqual(after(), before());
const times = { before: [] as number[], after: [] as number[] };
const runs = { before, after };
for (let i = 0; i < 101; i++) {
  for (const key of i % 2 ? (['before', 'after'] as const) : (['after', 'before'] as const)) {
    const start = performance.now();
    runs[key]();
    if (i >= 20) times[key].push(performance.now() - start);
  }
}
for (const [key, values] of Object.entries(times)) {
  console.log('timeline', key, 'ms', values.sort((a, b) => a - b)[40].toFixed(3));
}
