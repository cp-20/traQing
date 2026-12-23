import { expect, test } from 'bun:test';
import type { Channel } from '@/server/traq/client';
import { buildDirectory } from '@/server/traq/directory';

const channel = (id: string, name: string, parentId: string | null = null, archived = false) =>
  ({ id, name, parentId, archived, topic: '', children: [] }) as unknown as Channel;

const shortOf = (channels: Channel[]) => {
  const { channels: all } = buildDirectory([], channels, [], []);
  return Object.fromEntries([...all.values()].map(({ path, short }) => [path, short]));
};

test('上の階層は、兄弟と区別できるところまで残す', () => {
  const short = shortOf([
    channel('1', 'team'),
    channel('2', 'times'),
    channel('3', 'event'),
    channel('11', 'graphics', '1'),
    channel('12', 'Game', '1'),
    channel('111', 'progress', '11'),
    channel('21', '23', '2'),
    channel('211', 'progress', '21'),
    channel('31', 'graphics', '3'),
  ]);
  expect(short).toMatchObject({
    team: '',
    'team/graphics': 'te',
    'team/graphics/progress': 'te/gr',
    'times/23/progress': 'ti/2',
    'event/graphics': 'e',
  });
});

test('アーカイブされた兄弟は、区別する相手に含めない', () => {
  const channels = [
    channel('1', 'random'),
    channel('2', 'rental', null, true),
    channel('11', 'a', '1'),
    channel('21', 'b', '2'),
  ];
  expect(shortOf(channels)).toMatchObject({ 'random/a': 'r', 'rental/b': 're' });
});

test('ほかの名前の先頭と同じ名前は、略さない', () => {
  const channels = [channel('1', 'team'), channel('2', 'team2'), channel('11', 'a', '1'), channel('21', 'b', '2')];
  expect(shortOf(channels)).toMatchObject({ 'team/a': 'team', 'team2/b': 'team2' });
});
