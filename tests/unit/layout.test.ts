import { expect, test } from 'bun:test';
import { mapFrame, nest, squarify, squarifyWithRest } from '@/server/layout';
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
