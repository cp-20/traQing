import { expect, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { loadConfigFromFile } from 'vite';

test('BunでViteのビルド設定を読み込み、highlight.jsのCommonJS版の言語定義を参照できる', async () => {
  const root = resolve(import.meta.dir, '..');
  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, undefined, root);
  const language = createRequire(import.meta.url).resolve('highlight.js/lib/languages/haskell');
  expect(loaded?.config.resolve?.alias).toMatchObject({ '@highlight-languages': dirname(language) });
});
