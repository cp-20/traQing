import { describe, expect, test } from 'bun:test';
import type { Channel, Stamp, User } from 'traq-bot-ts';
import { imageSources } from '../src/lib/imageProxy';
import { searchChannels, searchStamps, searchUsers } from '../src/lib/search';
import { cumulativeSeries } from '../src/lib/timeline';
import { canonicalPath } from '../src/utils/canonicalPath';
import { findChannelId, findChannelIdByUrlPath } from '../src/utils/channelPath';
import { findByUrlName, indexByIdAndName } from '../src/utils/indexByIdAndName';

describe('一覧のインデックスと検索', () => {
  test('取得した配列を共有し、同じ件数の新しい一覧に古い結果を返さない', () => {
    const first = [{ id: 'a', name: 'cat' }] as Stamp[];
    const second = [{ id: 'b', name: 'cateye' }] as Stamp[];
    const index = indexByIdAndName(first);
    expect(indexByIdAndName(first)).toBe(index);
    expect(index.byId.get('a')).toBe(first[0]);
    expect(indexByIdAndName(second).byName.get('cateye')).toBe(second[0]);
    expect(searchStamps(first, 'Cat')).toEqual(first);
    expect(searchStamps(second, 'Cat')).toEqual(second);
  });

  test('表示名も検索でき、名前の先頭に一致する候補を優先する', () => {
    const users = [
      { id: '1', name: 'bob', displayName: 'ボブ' },
      { id: '2', name: 'ocean', displayName: '海' },
    ] as User[];
    expect(searchUsers(users, 'ボブ')).toEqual([users[0]]);
    expect(searchUsers(users, 'O')).toEqual([users[1], users[0]]);
    expect(users[0].id).toBe('1');
  });

  test('階層のあるチャンネル名を検索し、一覧にない子を除外する', () => {
    const channels = [
      { id: '1', name: 'test', parentId: null, children: ['2', '3'] },
      { id: '2', name: 'sub', parentId: '1', children: [] },
    ] as Channel[];
    expect(searchChannels(channels, 'test/S')).toEqual([channels[1]]);
    expect(searchChannels(channels, 'sub/test')).toEqual([]);
  });
});

describe('URLの名前の解決', () => {
  test('大文字小文字の違いを無視し、完全一致を優先する', () => {
    const items = [
      { id: '1', name: 'Foo' },
      { id: '2', name: 'foo' },
      { id: '3', name: 'Bar_Baz' },
    ];
    expect(findByUrlName(items, 'Foo')?.id).toBe('1');
    expect(findByUrlName(items, 'foo')?.id).toBe('2');
    expect(findByUrlName(items, 'FOO')?.id).toBe('1');
    expect(findByUrlName(items, 'bar_baz')?.id).toBe('3');
    expect(findByUrlName(items, 'bar')).toBeUndefined();
  });

  test('チャンネルは各階層の大文字小文字を無視し、別の親の同名チャンネルと混同しない', () => {
    const channels = [
      { id: '1', name: 'Team', parentId: null },
      { id: '2', name: 'SysAd', parentId: '1' },
      { id: '3', name: 'gps', parentId: null },
      { id: '4', name: 'sysad', parentId: '3' },
      { id: '5', name: 'team', parentId: null },
      { id: '6', name: 'Log', parentId: '5' },
    ] as Channel[];
    expect(findChannelIdByUrlPath(channels, 'Team/SysAd')).toBe('2');
    expect(findChannelIdByUrlPath(channels, 'TEAM/sysad')).toBe('2');
    expect(findChannelIdByUrlPath(channels, 'GPS/SYSAD')).toBe('4');
    expect(findChannelIdByUrlPath(channels, 'team/Log')).toBe('6');
    expect(findChannelIdByUrlPath(channels, 'sysad')).toBeUndefined();
    expect(findChannelIdByUrlPath(channels, 'gps/none')).toBeUndefined();
    expect(findChannelId(channels, 'GPS')).toBeUndefined();
  });
});

test('URLを正式な表記に直し、正しいURLはエンコードも含めて変えない', () => {
  expect(canonicalPath('/Users/CP20/Recap/2024', ['cp20'])).toBe('/users/cp20/recap/2024');
  expect(canonicalPath('/channels/TEAM/sysad/', ['team', 'SysAd'])).toBe('/channels/team/SysAd/');
  expect(canonicalPath('/groups/A%2Fb', ['a/B'])).toBe('/groups/a%2FB');
  for (const path of ['/groups/%E7%8F%AD', '/groups/班']) expect(canonicalPath(path, ['班'])).toBe(path);
  expect(canonicalPath('/stamps/a+b', ['a+b'])).toBe('/stamps/a+b');
});

test('累積グラフの欠けた日付・重複・順不同の結果と空の系列を扱う', () => {
  const { labels, values } = cumulativeSeries(
    [
      [
        { day: '03', count: 3 },
        { day: '01', count: 1 },
        { day: '03', count: 4 },
      ],
      [],
      [{ day: '02', count: 2 }],
    ],
    (item) => item.day,
  );
  expect(labels).toEqual(['01', '02', '03']);
  expect(values).toEqual([
    [1, 1, 8],
    [0, 0, 0],
    [0, 2, 2],
  ]);
});

test('画像はプロキシの対応サイズに丸め、同じURLを2倍候補に含めない', () => {
  expect(imageSources('stamp/a', 20).srcSet).toBeUndefined();
  const avatar = imageSources('user/a', 56);
  expect(avatar.src).toEndWith('format=webp&width=64&height=64');
  expect(avatar.srcSet).toEndWith('format=webp&width=128&height=128 2x');
  expect(imageSources('user/a', 999).srcSet).toBeUndefined();
});
