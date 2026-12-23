import { expect, test } from 'bun:test';
import { huddle } from '@/client/lib/huddle';

// 19人と、入りきらない人数の丸。
const most = 20;

test('輪に並べた丸は、重ならず、囲む円からはみ出さない', () => {
  for (let count = 1; count <= most; count++) {
    const { size, spots } = huddle(count);
    expect(spots).toHaveLength(count);
    spots.forEach(([x, y], index) => {
      expect(Math.hypot(x, y) + 0.5).toBeLessThanOrEqual(size / 2 + 1e-9);
      for (const [cx, cy] of spots.slice(index + 1)) expect(Math.hypot(x - cx, y - cy)).toBeGreaterThan(1.07);
    });
  }
});

test('人が多いほど大きく、隙間の少ない輪になる', () => {
  const sizes = Array.from({ length: most }, (_, index) => huddle(index + 1).size);
  expect(sizes).toEqual(sizes.toSorted((a, b) => a - b));
  // 丸の面積の合計が、囲む円の半分近くを占める。
  for (const [index, size] of sizes.entries()) expect((index + 1) / size ** 2).toBeGreaterThan(0.45);
  // 先に渡した人ほど中心に近い。
  const { spots } = huddle(19);
  // 三角関数の最後の桁はCPUによって違うので、同じ輪の中の誤差は丸める。
  const distances = spots.map(([x, y]) => Number(Math.hypot(x, y).toFixed(6)));
  expect(distances[0]).toBe(0);
  expect(distances).toEqual(distances.toSorted((a, b) => a - b));
});
