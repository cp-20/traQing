import { expect, test } from 'bun:test';
import { widthsNeeded } from '@/client/ui/path';

test('上の階層ほど広い幅を要り、幅が減ると上から順に略される', () => {
  const needed = widthsNeeded(['team', 'graphics', 'sound', 'progress'], ['te', 'gr', 's']);
  expect(needed).toHaveLength(4);
  expect(needed).toEqual(needed.toSorted((a, b) => b - a));
  expect(new Set(needed).size).toBe(4);
});

test('最上位のチャンネルには、略すところがない', () => {
  expect(widthsNeeded(['random'], [])).toHaveLength(1);
});
