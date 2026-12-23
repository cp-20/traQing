import { expect, test } from 'bun:test';
import { mapFrame, nest, packCircles, squarify } from '@/server/layout';
import type { Box } from '@/shared/types';

const values = Array.from({ length: 50 }, (_, index) => Math.round(2000 / (index + 1)) + 20);

test('円は、領域からはみ出さず、互いに重ならず、大きい順に置く', () => {
  for (const aspect of [2.9, 0.95]) {
    const boxes = packCircles(values, aspect);
    expect(boxes).toHaveLength(values.length);
    // 割合を、横がaspect、縦が1の座標に戻す。
    const circles = boxes.map(([x, y, width, height]) => {
      const r = (width / 200) * aspect;
      expect(Math.abs(r - height / 200)).toBeLessThan(0.001);
      return { x: (x / 100) * aspect + r, y: y / 100 + r, r };
    });
    for (const [index, { x, y, r }] of circles.entries()) {
      expect(Math.min(x - r, y - r, aspect - x - r, 1 - y - r)).toBeGreaterThan(-0.002);
      for (const other of circles.slice(0, index))
        expect(Math.hypot(x - other.x, y - other.y)).toBeGreaterThan(r + other.r - 0.002);
      expect(r).toBeLessThanOrEqual((circles[index - 1]?.r ?? Infinity) + 0.0001);
    }
    // 小さい人の顔も見分けられる大きさを保つ。
    expect(Math.min(...circles.map(({ r }) => r)) / (circles[0]?.r ?? 1)).toBeGreaterThan(0.15);
  }
});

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
  expect(packCircles([], 2)).toEqual([]);
  expect(packCircles([5], 2)).toEqual([[25, 0, 50, 100]]);
  expect(squarify([], 2)).toEqual([]);
  expect(squarify([0, 0], 2)).toEqual([
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]);
  expect(squarify([7], 2)).toEqual([[0, 0, 100, 100]]);
});
