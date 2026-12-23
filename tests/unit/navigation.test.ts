import { describe, expect, test } from 'bun:test';
import { canonicalPath } from '@/client/lib/canonical';
import { channelPath, targetName, targetPath, userPath } from '@/client/lib/paths';
import { matchRoute } from '@/client/lib/router';
import { allRoutes, findPage, routes } from '@/client/routes';

const page = (pathname: string) => {
  const { route, params } = findPage(pathname);
  return [route.file, params];
};

describe('URLと画面の対応', () => {
  test.each([
    ['/', 'home', {}],
    ['/users', 'users', {}],
    ['/users/', 'users', {}],
    ['/Users/CP20', 'user', { name: 'CP20' }],
    ['/users/alice/recap/2026', 'recap', { name: 'alice', year: '2026' }],
    ['/channels/gps/times/alice', 'channel', { rest: 'gps/times/alice' }],
    ['/channels/%E9%9B%91%E8%AB%87', 'channel', { rest: '雑談' }],
    ['/stamps/iine', 'stamp', { name: 'iine' }],
    ['/stamps/100%', 'stamp', { name: '100%' }],
    ['/groups/SysAd', 'group', { name: 'SysAd' }],
  ])('%s は %s を開く', (pathname, file, params) => {
    expect(page(pathname)).toEqual([file, params]);
  });

  test.each(['/nothing', '/users/alice/unknown', '/users/alice/recap/2026/x', '/stamps/a/b'])(
    '%s は見つからない',
    (pathname) => {
      expect(matchRoute(routes, pathname)).toBeUndefined();
      expect(page(pathname)[0]).toBe('not-found');
    },
  );

  test('すべての画面のファイルがある', async () => {
    for (const { file } of allRoutes) {
      expect([file, await Bun.file(`src/client/pages/${file}.tsx`).exists()]).toEqual([file, true]);
    }
  });
});

describe('正式な表記への書き換え', () => {
  test.each([
    ['/users/CP20', ['cp20'], '/users/cp20'],
    ['/Users/cp20/Recap/2024', ['cp20'], '/users/cp20/recap/2024'],
    ['/channels/GPS/Times/cp20/', ['gps', 'times', 'cp20'], '/channels/gps/times/cp20'],
    ['/channels/%E9%9B%91%E8%AB%87', ['雑談'], '/channels/%E9%9B%91%E8%AB%87'],
    ['/channels/雑談', ['雑談'], '/channels/雑談'],
    ['/groups/a%2Fb', ['a/b'], '/groups/a%2Fb'],
  ])('%s', (pathname, names, expected) => {
    expect(canonicalPath(pathname, names)).toBe(expected);
    // 書き換えた結果は、もう書き換わらない。転送が繰り返されない。
    expect(canonicalPath(expected, names)).toBe(expected);
  });
});

test('名前に記号があっても、リンクが壊れない', () => {
  expect(userPath('a/b?c#d')).toBe('/users/a%2Fb%3Fc%23d');
  expect(channelPath('gps/times/%')).toBe('/channels/gps/times/%25');
  expect(page(new URL(channelPath('a b/100%'), 'http://localhost').pathname)).toEqual([
    'channel',
    { rest: 'a b/100%' },
  ]);
});

test('消えた対象は、リンクにせず名前の代わりを出す', () => {
  for (const type of ['user', 'channel', 'stamp', 'group'] as const) {
    const target = { type, id: 'x', ref: null };
    expect(targetPath(target)).toBeUndefined();
    expect(targetName(target)).toMatch(/不明|削除/);
  }
});
