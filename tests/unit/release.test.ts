import { expect, test } from 'bun:test';
import { nextVersion } from '../../scripts/next-version';

test('ふだんは、最新のタグのパッチを1つ上げる', () => {
  expect(nextVersion('2.0.0', ['2.0.0', '2.0.9', '2.0.10', '1.2.10']).next).toBe('2.0.11');
});

test('package.jsonのバージョンを上げたときは、その値を使う', () => {
  expect(nextVersion('2.1.0', ['2.0.10']).next).toBe('2.1.0');
  expect(nextVersion('2.0.0', ['1.2.9', '1.2.10', 'v1.0.2']).next).toBe('2.0.0');
});

test('バージョンではないタグは無視する', () => {
  expect(nextVersion('2.0.0', ['', 'v9.0.0', '3.0.0-rc1'])).toEqual({ latest: undefined, next: '2.0.0' });
});

// 手元・CI・公開するイメージで違うBunを使うと、テストした動作が本番の動作にならない。
test('Bunのバージョンが、すべての場所で揃っている', async () => {
  const { packageManager, devDependencies } = await Bun.file('package.json').json();
  const version = packageManager.replace('bun@', '');
  const image = (await Bun.file('Dockerfile').text()).match(/FROM oven\/bun:([\d.]+)/)?.[1];
  expect([Bun.version, image, devDependencies['@types/bun']]).toEqual([version, version, version]);
});
