import { expect, test } from 'bun:test';
import { float, mapFrame, nest, skies, squarify, squarifyWithRest } from '@/server/layout';
import type { Box } from '@/shared/types';

const values = Array.from({ length: 50 }, (_, index) => Math.round(2000 / (index + 1)) + 20);

test('長方形は、面積が値に比例し、隙間なく領域を埋める', () => {
  const total = values.reduce((sum, value) => sum + value, 0);
  for (const aspect of [2.4, 0.72]) {
    const boxes = squarify(values, aspect);
    boxes.forEach(([x, y, width, height], index) => {
      expect(Math.abs((width * height) / 10_000 - (values[index] ?? 0) / total)).toBeLessThan(0.0005);
      expect(Math.max(x + width, y + height)).toBeLessThan(100.1);
    });
    expect(boxes.reduce((sum, [, , width, height]) => sum + width * height, 0) / 10_000).toBeCloseTo(1, 2);
  }
});

test('まとめた残りがどれだけ多くても、ほかのマスを細くつぶさず、残りを右下の隅に置く', () => {
  const counts = values.slice(0, 24);
  const listed = counts.reduce((sum, value) => sum + value, 0);
  for (const aspect of [2.4, 1, 0.66]) {
    for (const share of [0.01, 0.05, 0.2, 0.5, 0.9]) {
      const rest = (listed * share) / (1 - share);
      const boxes = squarifyWithRest(counts, rest, aspect);
      expect(boxes).toHaveLength(counts.length + 1);
      boxes.forEach(([, , width, height], index) => {
        expect(Math.abs((width * height) / 10_000 - (counts[index] ?? rest) / (listed + rest))).toBeLessThan(0.002);
        const ratio = (width * aspect) / height;
        if (index < counts.length) expect(Math.max(ratio, 1 / ratio)).toBeLessThan(5);
      });
      const [x, y, width, height] = boxes.at(-1) ?? [0, 0, 0, 0];
      expect(Math.abs(x + width - 100)).toBeLessThan(0.1);
      expect(Math.abs(y + height - 100)).toBeLessThan(0.1);
    }
  }
});

test('入れ子の長方形は、どの深さでも、件数の比のとおりに外側の区画を埋める', () => {
  type Tree = { count: number; nodes?: Tree[]; box?: Box };
  const leaf = (count: number): Tree => ({ count });
  const group = (...nodes: Tree[]): Tree => ({ count: nodes.reduce((sum, { count }) => sum + count, 0), nodes });
  const trees = [group(group(leaf(300), leaf(100)), leaf(200)), leaf(250), group(leaf(8), leaf(2))];
  const check = (nodes: Tree[]) => {
    const total = nodes.reduce((sum, { count }) => sum + count, 0);
    for (const { count, box, nodes: inner } of nodes) {
      const [, , width, height] = box ?? [0, 0, 0, 0];
      expect((width * height) / 10_000).toBeCloseTo(count / total, 2);
      if (inner) check(inner);
    }
  };
  for (const [width, height] of [
    [1088, 544],
    [312, 473],
    [20, 20],
  ] as const) {
    nest(trees, width, height, (tree, box) => {
      tree.box = box;
    });
    check(trees);
  }
});

test('入れ子の長方形は、見出しの高さを除いた範囲の縦横比で並べる', () => {
  // 見出しを除くと横長になる区画。横に並べたほうが、それぞれが正方形に近い。
  const boxes: Box[] = [];
  const height = 100;
  const width = height - mapFrame.label + 8;
  nest([{ count: 2, nodes: [{ count: 1 }, { count: 1 }] }], width, height, (_, box) => boxes.push(box));
  expect(boxes.slice(1)).toEqual([
    [0, 0, 50, 100],
    [50, 0, 50, 100],
  ]);
});

test('並べるものがないときや1つだけのときも、計算できる', () => {
  expect(squarify([], 2)).toEqual([]);
  expect(squarify([0, 0], 2)).toEqual([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  expect(squarify([7], 2)).toEqual([[0, 0, 100, 100]]);
});

// 学年ごとの人数と、件数の散らばりが違う例。
const crowds = Object.entries({
  人数に差がある: [26, 43, 32, 22, 6, 8, 1, 1, 1],
  '1つの学年に集まる': [90],
  '1人だけ': [1],
  '2つの学年だけ': [60, 3],
  学年が多い: [12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
}).map(([name, sizes]) => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const columns = sizes.map((size) =>
    Array.from({ length: size }, () => ({
      value: Math.round(3 * Math.exp(random() * 6)),
      letters: 4 + Math.floor(random() * 20),
    })).toSorted((a, b) => b.value - a.value),
  );
  return { name, columns };
});

for (const { name, columns } of crowds)
  for (const [shape, sky] of [['wide', skies.wide] as const, ['narrow', skies.narrow(columns.length)] as const])
    test(`浮かべた顔と名前は、重ならず、自分の列からはみ出さない (${name}、${shape})`, () => {
      const { columns: placed, ticks } = float(columns, sky);
      expect(placed.map(({ spots }) => spots.length)).toEqual(columns.map(({ length }) => length));
      // 1つの学年は、横に送らなくても全体が画面に入る。
      if (shape === 'narrow') for (const { width } of placed) expect((width / 100) * sky.width).toBeLessThan(312);
      const shapes = placed.flatMap(({ left, width, spots }) =>
        spots.map(([x, y, size, caption]) => ({
          x: (x / 100) * sky.width,
          y: (y / 100) * sky.height,
          radius: ((size / 100) * sky.width) / 2,
          half: ((caption / 100) * sky.width) / 2,
          from: (left / 100) * sky.width,
          to: ((left + width) / 100) * sky.width,
        })),
      );
      // 割合を小数第2位に丸めるので、その分のずれは許す。
      const slack = 0.5;
      for (const { x, y, radius, half, from, to } of shapes) {
        const reach = Math.max(radius, half);
        expect(x - reach).toBeGreaterThan(from - slack);
        expect(x + reach).toBeLessThan(to + slack);
        expect(y - radius).toBeGreaterThan(sky.top - slack);
        expect(y + radius + (half && 14)).toBeLessThan(sky.height - sky.bottom + slack);
      }
      const overlapping = shapes.flatMap((a, index) =>
        shapes.slice(index + 1).filter((b) => {
          const covers = (circle: typeof a, named: typeof a) =>
            named.half > 0 &&
            Math.hypot(
              Math.max(0, Math.abs(circle.x - named.x) - named.half),
              Math.max(0, named.y + named.radius - circle.y, circle.y - named.y - named.radius - 14),
            ) <
              circle.radius - slack;
          return Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius - slack || covers(a, b) || covers(b, a);
        }),
      );
      expect(overlapping.length).toBe(0);
      // 高いほど多い。
      expect(ticks.map(({ at }) => at)).toEqual(ticks.map(({ at }) => at).toSorted((a, b) => b - a));
      const middle = (from: number, to: number) => {
        const spots = columns.flatMap((column, index) =>
          column.flatMap(({ value }, at) => (value >= from && value < to ? [placed[index]?.spots[at]?.[1] ?? 0] : [])),
        );
        return spots.reduce((sum, y) => sum + y, 0) / spots.length;
      };
      if (shapes.length > 50) expect(middle(300, Infinity)).toBeLessThan(middle(0, 30) - 25);
    });
