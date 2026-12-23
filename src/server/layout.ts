import type { Box } from '@/shared/types';

// 図を描く領域の縦横比。広い画面と狭い画面で変える。CSS (lists.css) と揃える。
export const shapes = {
  crowd: { wide: 2.9, narrow: 0.95 },
  map: { wide: 2, narrow: 0.66 },
};

// 地図を描く幅の目安。見出しの高さが占める割合を見積もるのに使う。
export const mapWidths = { wide: 1088, narrow: 312 };

// 地図の見出しと余白の大きさ (px)。これより小さい区画では見出しを省く。CSS (lists.css) と揃える。
export const mapFrame = { label: 24, padding: 4, minWidth: 64, minHeight: 56 };

// 円を、中心に近い場所から順に、重ならないように詰める。値は大きい順に渡す。
// 返すのは、横をaspect、縦を1とした領域に収めたときの位置。
export const packCircles = (values: number[], aspect: number, gap = 0.035): Box[] => {
  const placed: { x: number; y: number; r: number }[] = [];
  const largest = Math.sqrt(values[0] ?? 1) || 1;
  for (const value of values) {
    // 差が大きすぎると顔が見えなくなるので、半径に下限を置く。
    const r = Math.max(0.16, Math.sqrt(Math.max(0, value)) / largest);
    placed.push({ ...nearestSpot(placed, r + gap, aspect), r });
  }
  const left = Math.min(...placed.map(({ x, r }) => x - r));
  const right = Math.max(...placed.map(({ x, r }) => x + r));
  const top = Math.min(...placed.map(({ y, r }) => y - r));
  const bottom = Math.max(...placed.map(({ y, r }) => y + r));
  const scale = Math.min(aspect / (right - left), 1 / (bottom - top));
  const marginX = (aspect - (right - left) * scale) / 2;
  const marginY = (1 - (bottom - top) * scale) / 2;
  return placed.map(({ x, y, r }) =>
    percent((x - r - left) * scale + marginX, (y - r - top) * scale + marginY, 2 * r * scale, 2 * r * scale, aspect, 1),
  );
};

const nearestSpot = (placed: { x: number; y: number; r: number }[], r: number, aspect: number) => {
  if (placed.length === 0) return { x: 0, y: 0 };
  let best = { x: 0, y: 0 };
  let distance = Infinity;
  const consider = (x: number, y: number) => {
    // 横長の領域では横へ広がるように、縦の遠さを重くみる。
    const candidate = Math.hypot(x / aspect, y);
    if (candidate >= distance) return;
    for (const other of placed) if (Math.hypot(x - other.x, y - other.y) < r + other.r - 1e-6) return;
    best = { x, y };
    distance = candidate;
  };
  placed.forEach((a, index) => {
    if (index === 0) {
      consider(a.x + a.r + r, a.y);
      consider(a.x - a.r - r, a.y);
    }
    // 2つの円の両方に接する場所を試す。
    for (const b of placed.slice(0, index)) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const toA = a.r + r;
      const toB = b.r + r;
      if (d > toA + toB) continue;
      const along = (toA * toA - toB * toB + d * d) / (2 * d);
      const height = Math.sqrt(Math.max(0, toA * toA - along * along));
      for (const side of [1, -1]) {
        consider(a.x + (dx * along - side * dy * height) / d, a.y + (dy * along + side * dx * height) / d);
      }
    }
  });
  return best;
};

const round = (value: number) => Math.round(value * 100) / 100;
const percent = (x: number, y: number, width: number, height: number, w: number, h: number): Box => [
  round((x / w) * 100),
  round((y / h) * 100),
  round((width / w) * 100),
  round((height / h) * 100),
];

// 面積が値に比例する長方形で、領域を埋める。正方形に近い形を保つ (squarified treemap)。値は大きい順に渡す。
export const squarify = (values: number[], aspect: number): Box[] => {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => [0, 0, 0, 0]);
  const areas = values.map((value) => (value / total) * aspect);
  const boxes: Box[] = [];
  let [x, y, width, height] = [0, 0, aspect, 1];
  for (let start = 0; start < areas.length;) {
    const side = Math.min(width, height);
    let end = start + 1;
    let sum = areas[start] ?? 0;
    const worst = (upTo: number, area: number) => {
      const thickness = area / side;
      return Math.max(
        ...areas.slice(start, upTo).map((value) => {
          const length = value / thickness;
          return Math.max(length / thickness, thickness / length);
        }),
      );
    };
    while (end < areas.length && worst(end + 1, sum + (areas[end] ?? 0)) <= worst(end, sum)) sum += areas[end++] ?? 0;
    const thickness = sum / side;
    let offset = 0;
    for (const area of areas.slice(start, end)) {
      const length = area / thickness;
      boxes.push(
        width >= height
          ? percent(x, y + offset, thickness, length, aspect, 1)
          : percent(x + offset, y, length, thickness, aspect, 1),
      );
      offset += length;
    }
    if (width >= height) [x, width] = [x + thickness, width - thickness];
    else [y, height] = [y + thickness, height - thickness];
    start = end;
  }
  return boxes;
};

type Tree = { count: number; nodes?: Tree[] };

// 入れ子の長方形。それぞれの位置は、1つ外側の区画から見出しと余白を除いた範囲に対する割合で返す。
export const nest = <T extends Tree>(
  trees: T[],
  width: number,
  height: number,
  assign: (tree: T, box: Box) => void,
): void => {
  const boxes = squarify(
    trees.map(({ count }) => count),
    Math.max(1, width) / Math.max(1, height),
  );
  trees.forEach((tree, index) => {
    const box = boxes[index] ?? [0, 0, 0, 0];
    assign(tree, box);
    if (!tree.nodes) return;
    const [across, down] = [(box[2] / 100) * width, (box[3] / 100) * height];
    const { label, padding, minWidth, minHeight } = mapFrame;
    const labeled = across >= minWidth && down >= minHeight;
    nest(tree.nodes as T[], across - padding * 2, down - padding - (labeled ? label : padding), assign);
  });
};
