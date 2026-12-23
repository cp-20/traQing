import type { Box, Spot } from '@/shared/types';

// 地図を描く領域の縦横比。広い画面と狭い画面で変える。CSS (lists.css) と揃える。
export const mapAspects = { wide: 2, narrow: 0.66 };

// 地図を描く幅の目安。見出しの高さが占める割合を見積もるのに使う。
export const mapWidths = { wide: 1088, narrow: 312 };

// 地図の見出しと余白の大きさ (px)。これより小さい区画では見出しを省く。CSS (lists.css) と揃える。
export const mapFrame = { label: 24, padding: 4, minWidth: 64, minHeight: 56 };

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

// 図の中の一部に収める。
const inside = (boxes: Box[], [left, top, width, height]: Box): Box[] =>
  boxes.map(([x, y, w, h]) => [
    round(left + (x * width) / 100),
    round(top + (y * height) / 100),
    round((w * width) / 100),
    round((h * height) / 100),
  ]);
const flip = (boxes: Box[]): Box[] => boxes.map(([x, y, width, height]) => [y, x, height, width]);

// まとめた残りを、右下の隅に正方形に近い形で置く。
// 大きい順の列の最後に混ぜると、残りが手前のマスより大きいときに、手前のマスが細くつぶれる。
export const squarifyWithRest = (values: number[], rest: number, aspect: number): Box[] => {
  if (values.length === 0 || rest <= (values.at(-1) ?? 0) * 1.5) return squarify([...values, rest], aspect);
  if (aspect < 1) return flip(squarifyWithRest(values, rest, 1 / aspect));
  const total = values.reduce((sum, value) => sum + value, rest);
  const area = (value: number) => (value / total) * aspect;
  // 右の端に列を作り、小さいマスから順に残りの上へ積む。列の幅が残りの一辺と同じくらいになるまで入れる。
  // 残りだけで列が十分に太いときは、上に積むと、そのマスのほうが細くなる。
  let from = values.length;
  let column = area(rest);
  const wanted = column < 0.4 ? Math.sqrt(column) : 0;
  while (from > 0 && column < wanted) column += area(values[--from] ?? 0);
  const above = 1 - area(rest) / column;
  const left = 100 - (column / aspect) * 100;
  return [
    ...inside(squarify(values.slice(0, from), aspect - column), [0, 0, left, 100]),
    ...inside(squarify(values.slice(from), column / above), [left, 0, 100 - left, above * 100]),
    ...inside([[0, 0, 100, 100]], [left, above * 100, 100 - left, 100 - above * 100]),
  ];
};

type Tree = { count: number; rest?: number; nodes?: Tree[] };

// 入れ子の長方形。それぞれの位置は、1つ外側の区画から見出しと余白を除いた範囲に対する割合で返す。
export const nest = <T extends Tree>(
  trees: T[],
  width: number,
  height: number,
  assign: (tree: T, box: Box) => void,
): void => {
  const aspect = Math.max(1, width) / Math.max(1, height);
  const values = trees.map(({ count }) => count);
  const boxes = trees.at(-1)?.rest
    ? squarifyWithRest(values.slice(0, -1), values.at(-1) ?? 0, aspect)
    : squarify(values, aspect);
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

// 顔を浮かべる図の寸法 (px)。上下には目盛りと列の名前を置く場所を空ける。CSS (lists.css) と揃える。
type Sky = { width: number; height: number; top: number; bottom: number; left: number };

// 狭い画面では、横に送って見る。列が少ないときは、1つの列が画面からはみ出さないように、画面の幅に近づける。
export const skies = {
  wide: { width: 1088, height: 560, top: 8, bottom: 60, left: 44 },
  narrow: (columns: number) => ({
    width: Math.min(960, Math.max(312, columns * 120)),
    height: 480,
    top: 8,
    bottom: 60,
    left: 40,
  }),
} satisfies { wide: Sky; narrow: (columns: number) => Sky };

const face = { min: 22, max: 72, gap: 4, column: 64 };
// 顔の下に添える名前。小さい顔には付けない。長い名前は、描くときに途中で切る。
const caption = { face: 27, letter: 7.2, padding: 10, max: 96, height: 14 };

type Item = { value: number; letters: number };
type Placement = { x: number; y: number; radius: number; caption: number };

// 高さyに置くとき、すでに置いたものに触れないために、横に最低限離す距離。触れない高さなら0。
const clearance = (y: number, spot: Omit<Placement, 'x' | 'y'>, other: Placement) => {
  // 円どうしの中心が縦にdyずれているときの、横の距離。
  const chord = (reach: number, dy: number) => (dy < reach ? Math.sqrt(reach ** 2 - dy ** 2) : 0);
  const underneath = (circle: { y: number; radius: number }, named: Omit<Placement, 'x'>) => {
    if (!named.caption) return 0;
    const middle = named.y + named.radius + caption.height / 2;
    const side = chord(circle.radius + 1, Math.max(0, Math.abs(circle.y - middle) - caption.height / 2));
    return side && side + named.caption / 2;
  };
  const beside =
    spot.caption && other.caption && Math.abs(y + spot.radius - other.y - other.radius) < caption.height
      ? (spot.caption + other.caption) / 2 + face.gap
      : 0;
  return Math.max(
    chord(spot.radius + other.radius + face.gap, Math.abs(y - other.y)),
    underneath({ y, radius: spot.radius }, other),
    underneath(other, { y, ...spot }),
    beside,
  );
};

type Search = { center: number; reach: number; highest: number; lowest: number; wanted: number };

// 置きたい高さからいちばん近い空き。高さは件数を表すので、横へ逃がすほうを選びやすくする。
const nearest = (
  spot: Omit<Placement, 'x' | 'y'>,
  placed: Placement[],
  { center, reach, highest, lowest, wanted }: Search,
) => {
  let best: { x: number; y: number; cost: number } | undefined;
  for (let step = 0; step <= lowest - highest && (!best || step * 3 < best.cost); step += 2) {
    for (const y of step === 0 ? [wanted] : [wanted - step, wanted + step]) {
      if (y < highest || y > lowest) continue;
      const blocked = placed.flatMap((other) => {
        const away = clearance(y, spot, other);
        return away > 0 ? [{ from: other.x - away, to: other.x + away }] : [];
      });
      // 真ん中から左右へ、ふさがっている区間を飛び越えていく。
      for (const side of [-1, 1]) {
        let x = center;
        for (;;) {
          const block = blocked.find(({ from, to }) => x > from + 0.01 && x < to - 0.01);
          if (!block || Math.abs(x - center) > reach) break;
          x = side < 0 ? block.from : block.to;
        }
        const cost = step * 3 + Math.abs(x - center);
        if (Math.abs(x - center) <= reach && (!best || cost < best.cost)) best = { x, y, cost };
      }
    }
  }
  return best;
};

// 列ごとに、値の大きさを高さ (対数) にして丸を浮かべる。重なるときは横へ、列の幅を超えるときは上下へ、いちばん近い空きに逃がす。
// 値は列ごとに大きい順に渡す。位置と直径と名前の幅は、図の幅と高さに対する割合で返す。
export const float = (columns: Item[][], sky: Sky) => {
  const { width, height, top, bottom, left } = sky;
  const values = columns.flat().map(({ value }) => value);
  if (values.length === 0) return { columns: [], ticks: [] };
  const [low, high] = [Math.min(...values), Math.max(...values)];
  // 値がほとんど同じときに、わずかな差を大きく見せない。
  const range = Math.max(Math.log(high / low), Math.log(3));
  const riseOf = (value: number) => Math.log(value / low) / range;
  const [ceiling, floor] = [top, height - bottom];
  const across = width - left;

  const arrange = (scale: number, forced: boolean) => {
    const sizeOf = (value: number) => (face.min + (face.max - face.min) * riseOf(value) ** 1.6) * scale;
    // 人の多い列ほど広くする。面積に比例させると、少ない列の名前が入らない。
    const weights = columns.map(
      (column) => column.reduce((sum, { value }) => sum + (sizeOf(value) + face.gap) ** 2, 0) ** 0.75,
    );
    const weight = weights.reduce((sum, value) => sum + value, 0);
    const spare = Math.max(0, across - face.column * columns.length);
    let x = left;
    const arranged = [];
    for (const [index, column] of columns.entries()) {
      const span = (across - spare) / columns.length + (spare * (weights[index] ?? 0)) / weight;
      const center = x + span / 2;
      const placed: Placement[] = [];
      for (const { value, letters } of column) {
        const radius = sizeOf(value) / 2;
        const find = (named: number) => {
          const [highest, lowest] = [ceiling + radius, floor - radius - (named && caption.height)];
          const wanted = lowest - riseOf(value) * (lowest - highest);
          const reach = Math.max(0, (span - Math.max(radius * 2, named)) / 2);
          const spot = { radius, caption: named };
          const best = nearest(spot, placed, { center, reach, highest, lowest, wanted });
          return { x: center, y: wanted, cost: Infinity, ...best, ...spot };
        };
        const wide = Math.min(span, caption.max, letters * caption.letter + caption.padding);
        let spot = find(radius * 2 < caption.face ? 0 : wide);
        // 名前の分だけ件数の高さから遠くなるなら、名前を付けない。大きい顔ほど、名前のほうを優先する。
        if (spot.caption && spot.cost > radius * 2) {
          const bare = find(0);
          if (bare.cost < spot.cost - radius * 2 || spot.cost === Infinity) spot = bare;
        }
        if (spot.cost === Infinity && !forced) return undefined;
        placed.push({ x: spot.x, y: spot.y, radius, caption: spot.caption });
      }
      arranged.push({ left: x, span, placed });
      x += span;
    }
    return arranged;
  };

  // 入りきらないときは、全体を小さくする。
  let arranged = arrange(1, false);
  for (let scale = 0.9; !arranged; scale -= 0.1) arranged = arrange(scale, scale < 0.45);
  const percentOf = (value: number) => round((value / width) * 100);

  // 目盛りは、10倍ごとか、範囲が狭いときは1・2・5の刻み。
  const ticks: { value: number; at: number }[] = [];
  const steps = high / low > 40 ? [1] : [1, 2, 5];
  for (let power = 1; power <= high; power *= 10) {
    for (const step of steps) {
      const value = power * step;
      if (value < low || value > high) continue;
      ticks.push({ value, at: round(((floor - riseOf(value) * (floor - ceiling)) / height) * 100) });
    }
  }
  return {
    columns: arranged.map(({ left: from, span, placed }) => ({
      left: percentOf(from),
      width: percentOf(span),
      spots: placed.map((spot): Spot => [
        percentOf(spot.x),
        round((spot.y / height) * 100),
        percentOf(spot.radius * 2),
        percentOf(spot.caption),
      ]),
    })),
    ticks,
  };
};
