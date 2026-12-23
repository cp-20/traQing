import { expect, test } from 'bun:test';
import { captionWidth, float, grounds, mapFrame, nest, pile, skies, squarify, squarifyWithRest } from '@/server/layout';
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
  人数に差がある: [18, 30, 22, 15, 5, 7, 1, 1, 1],
  '1つの学年だけを見る': [60],
  '1人だけ': [1],
  '2つの学年だけ': [20, 3],
  学年が多い: [1, 14, 8, 14, 9, 3, 9, 9, 3, 7, 3, 1, 4, 1, 5, 8, 1],
}).map(([name, sizes]) => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lanes = sizes.map((size, index) => ({
    gap: index % 3 === 0 ? 0 : 6,
    items: Array.from({ length: size }, () => ({
      value: Math.round(3 * Math.exp(random() * 6)),
      label: `@${'aMi_'.repeat(8).slice(0, 3 + Math.floor(random() * 20))}`,
    })).toSorted((a, b) => b.value - a.value),
  }));
  return { name, lanes };
});

for (const { name, lanes } of crowds)
  for (const shape of ['wide', 'narrow'] as const)
    test(`浮かべた顔は、全員に名前が付き、重ならず、件数の高さから離れない (${name}、${shape})`, () => {
      const sky = skies[shape](lanes.length > 1);
      const found = float(lanes, sky, true);
      expect(found).toBeDefined();
      if (!found) return;
      expect(found.lanes.map(({ spots }) => spots.length)).toEqual(lanes.map(({ items }) => items.length));
      const across = (percent: number) => (percent / 100) * found.width;
      const shapes = found.lanes.flatMap(({ left, width, spots }) =>
        spots.map(([x, y, size, caption]) => ({
          x: across(x),
          y: (y / 100) * sky.height,
          radius: across(size) / 2,
          half: across(caption) / 2,
          from: across(left),
          to: across(left + width),
        })),
      );
      // 割合を小数第2位に丸めるので、その分のずれは許す。
      const slack = 0.5;
      const items = lanes.flatMap((lane) => lane.items);
      const values = items.map(({ value }) => value);
      const [low, high] = [Math.min(...values), Math.max(...values)];
      for (const [index, { x, y, radius, half, from, to }] of shapes.entries()) {
        // 表示名だけでは誰か分からない人が多いので、IDは誰にでも付け、長いものだけ途中で切る。
        expect(half * 2).toBeGreaterThan(Math.min(56, captionWidth(items[index]?.label ?? '')) - slack);
        const reach = Math.max(radius, half);
        expect(x - reach).toBeGreaterThan(from - slack);
        expect(x + reach).toBeLessThan(to + slack);
        const [highest, lowest] = [sky.top + radius, sky.height - sky.bottom - radius - 14];
        expect(y).toBeGreaterThan(highest - slack);
        expect(y).toBeLessThan(lowest + slack);
        // 高いほど多い。重なりを避けるときも、件数の高さから大きくは動かさない。
        const rise = Math.log((values[index] ?? low) / low) / Math.max(Math.log(high / low), Math.log(3));
        expect(Math.abs(y - lowest + rise * (lowest - highest))).toBeLessThan(40 + slack);
      }
      const covers = (circle: (typeof shapes)[number], named: (typeof shapes)[number]) =>
        Math.hypot(
          Math.max(0, Math.abs(circle.x - named.x) - named.half),
          Math.max(0, named.y + named.radius - circle.y, circle.y - named.y - named.radius - 14),
        ) <
        circle.radius - slack;
      const overlapping = shapes.flatMap((a, index) =>
        shapes
          .slice(index + 1)
          .filter(
            (b) =>
              Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius - slack ||
              covers(a, b) ||
              covers(b, a) ||
              (Math.abs(a.x - b.x) < a.half + b.half - slack && Math.abs(a.y + a.radius - b.y - b.radius) < 14 - slack),
          ),
      );
      expect(overlapping).toEqual([]);
      expect(found.ticks.length).toBeGreaterThanOrEqual(high / low > 3 ? 2 : 0);
      expect(found.ticks.map(({ at }) => at)).toEqual(found.ticks.map(({ at }) => at).toSorted((a, b) => b - a));
      // 横に送れない図では、入りきらないことを知らせる。
      expect(float(lanes, sky, false)?.width).toBe(found.width > sky.width ? undefined : sky.width);
    });

test('対数の目盛りは、件数の幅が狭くても2本以上出す', () => {
  for (const [low, high] of [
    [105, 465],
    [850, 4350],
    [1, 900],
    [40, 130],
  ] as const) {
    const items = [high, low].map((value) => ({ value, label: '@a' }));
    const ticks = float([{ gap: 0, items }], skies.wide(true), true)?.ticks ?? [];
    expect(ticks.length).toBeWithin(2, 7);
    for (const { value } of ticks) expect(value).toBeWithin(low, high + 1);
  }
});

for (const [shape, ground] of Object.entries(grounds))
  for (const columns of [1, 7, 24, 30])
    test(`積もらせた四角は、面積が件数に比例し、重ならず、宙に浮かない (${shape}、${columns}列)`, () => {
      const { width, height } = ground(columns);
      const items = Array.from({ length: columns * 3 }, (_, index) => ({
        column: index % columns,
        count: Math.round(900 / (1 + ((index * 7) % 23))),
      }));
      const blocks = pile(items, columns, { width, height }).map((block, index) => {
        expect(block).toBeDefined();
        const [left, top, size] = block ?? [0, 0, 0];
        const side = (size / 100) * width;
        const upper = (top / 100) * height;
        return { ...items[index], left: (left / 100) * width, top: upper, side, bottom: upper + side };
      });
      const slack = 0.3;
      const largest = Math.max(...blocks.map(({ side }) => side));
      for (const { left, top, side, bottom, column = 0, count = 0 } of blocks) {
        expect(left).toBeGreaterThan(-slack);
        expect(left + side).toBeLessThan(width + slack);
        expect(top).toBeGreaterThan(-slack);
        expect(bottom).toBeLessThan(height + slack);
        // 小さすぎて見分けられないものだけ、18pxにそろえる。
        expect(Math.abs(side - Math.max(18, largest * Math.sqrt(count / 900)))).toBeLessThan(slack);
        // 隣の日の列の真ん中より遠くへは行かない。
        const across = width / columns;
        expect(Math.abs(left + side / 2 - (column + 0.5) * across)).toBeLessThan(Math.max(across, side / 2) + slack);
        const below = blocks.filter((other) => left < other.left + other.side + 3 && other.left < left + side + 3);
        expect(height - bottom < slack || below.some((other) => Math.abs(other.top - bottom - 3) < slack)).toBe(true);
      }
      const overlapping = blocks.flatMap((a, index) =>
        blocks
          .slice(index + 1)
          .filter(
            (b) =>
              Math.min(a.left + a.side, b.left + b.side) - Math.max(a.left, b.left) > slack &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack,
          ),
      );
      expect(overlapping).toEqual([]);
      // 絵が上限の大きさになるまでは、図の高さを使い切る。
      if (largest < 100) expect(Math.min(...blocks.map(({ top }) => top))).toBeLessThan(height * 0.4);
    });

test('積もらせるものがないときも、多すぎて入らないときも、計算できる', () => {
  const ground = { width: 100, height: 60 };
  expect(pile([], 3, ground)).toEqual([]);
  const crowded = Array.from({ length: 200 }, () => ({ column: 0, count: 1 }));
  expect(pile(crowded, 1, ground).filter((block) => block !== undefined)).toEqual([]);
});
