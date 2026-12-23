import { expect, test } from 'bun:test';
import type { Counted } from '@/server/db/stats';
import { standouts } from '@/server/standout';

const row = (bucket: number, id: string, count: number, people = count): Counted => ({ bucket, id, count, people });
const four = () => 4;

// どの日にも多く使われるスタンプと、その日だけ多いもの。
const rows = [
  ...[0, 1, 2, 3].flatMap((day) => [row(day, 'いつも', 50), row(day, 'ときどき', 10)]),
  row(1, '祝い', 20),
  row(2, '祝い', 1),
  row(3, '連打', 40, 1),
];

test('その日に目立って多いものを、いつも多いものより前に置く', () => {
  const days = standouts(rows, 4, four).map(({ items }) => items.map(({ id }) => id));
  expect(days).toEqual([
    ['いつも', 'ときどき'],
    ['祝い', 'いつも', 'ときどき'],
    ['いつも', 'ときどき', '祝い'],
    // 1人が続けて押しただけのものは、その日らしいとは数えない。
    ['いつも', '連打', 'ときどき'],
  ]);
});

test('倍率は、期間全体での割合から見込まれる数と比べる', () => {
  const [, second] = standouts(rows, 4, four);
  // 全体301件のうち21件。この日の80件なら、5.6件が見込まれる。
  expect(second?.items[0]).toMatchObject({ id: '祝い', count: 20 });
  expect(second?.items[0]?.times).toBeCloseTo(20 / ((80 * 21) / 301), 5);
});

test('並べる数は合計から決め、使われなかった日は空ける', () => {
  const days = standouts([row(0, 'a', 4), row(0, 'b', 4), row(2, 'a', 1)], 3, (total, most) =>
    Math.max(1, Math.round((2 * total) / most)),
  );
  expect(days.map(({ count, items }) => [count, items.length])).toEqual([
    [8, 2],
    [0, 0],
    [1, 1],
  ]);
});
