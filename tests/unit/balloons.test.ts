import { expect, test } from 'bun:test';
import { arrangeBalloons, balloonSkies } from '@/server/balloons';
import { dayFrom, HOUR, startOfDay } from '@/shared/time';

const day = (date: number) => startOfDay(dayFrom(2026, 11, date));
const born = (creatorId: string, createdAt: number, count: number) => ({ creatorId, createdAt, count });
const byCount = <T extends { count: number }>(stamps: T[]) => stamps.toSorted((a, b) => b.count - a.count);

test('同じ人が同じ日に作ったスタンプを1つにまとめ、作られた順に並べる', () => {
  const stamps = byCount([
    born('b', day(3) + 5 * HOUR, 4),
    born('a', day(3) + HOUR, 9),
    born('a', day(3) + 9 * HOUR, 0),
    born('a', day(8), 30),
    born('b', day(1), 1),
  ]);
  const { holders } = arrangeBalloons(stamps) ?? { holders: [] };
  expect(holders.map(({ creatorId, held }) => [creatorId, held.map(({ count }) => count)])).toEqual([
    ['b', [1]],
    ['a', [9, 0]],
    ['b', [4]],
    ['a', [30]],
  ]);
  expect(holders.every(({ rest }) => rest === 0)).toBe(true);
});

test('よく使われているものほど高く上げ、使われていないものは1回のものより低く置く', () => {
  const stamps = byCount([0, 1, 3, 20, 150].map((count, index) => born(String(index), day(index + 1), count)));
  const { holders, wide } = arrangeBalloons(stamps) ?? { holders: [], wide: undefined };
  const heights = holders.map((_, index) => wide?.lanes[index]?.spots[0]?.[1] ?? 0);
  expect(heights).toEqual(heights.toSorted((a, b) => b - a));
  expect(new Set(heights).size).toBe(5);
});

test('多すぎるときは、よく使われているものから入るだけ描き、描かない数を添える', () => {
  const stamps = byCount(
    Array.from({ length: 900 }, (_, index) =>
      born(String(index % 40), day(1 + (index % 28)), Math.round(800 / (index + 1))),
    ),
  );
  const { holders, wide, narrow } = arrangeBalloons(stamps) ?? { holders: [] };
  const drawn = holders.flatMap(({ held }) => held);
  expect(drawn.length).toBeWithin(20, 121);
  expect(wide?.width).toBe(balloonSkies.wide.width);
  expect(narrow?.width).toBeGreaterThan(balloonSkies.narrow.width);
  expect(Math.min(...drawn.map(({ count }) => count))).toBeGreaterThanOrEqual(stamps[drawn.length]?.count ?? 0);
  for (const { creatorId, held, rest } of holders) {
    const [first] = held;
    const same = stamps.filter((stamp) => stamp.creatorId === creatorId && stamp.createdAt === first?.createdAt);
    expect(held.length + rest).toBe(same.length);
  }
});

test('1つもないときも、計算できる', () => {
  expect(arrangeBalloons([])?.holders).toEqual([]);
});
