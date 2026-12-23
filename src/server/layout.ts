import type { Block, Box, Spot } from '@/shared/types';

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
export type Sky = {
  width: number;
  height: number;
  top: number;
  bottom: number;
  left: number;
  // 丸の直径。
  face: { min: number; max: number };
};

// 学年が1つだけのときは名前を書かないので、その分も顔に使う。
const face = { min: 24, max: 48 };
const bottomOf = (named: boolean) => (named ? 84 : 32);
export const skies = {
  wide: (named: boolean): Sky => ({ width: 1088, height: 600, top: 12, bottom: bottomOf(named), left: 44, face }),
  // 横に送って見るので、幅は入れるものに合わせて広げる。
  narrow: (named: boolean): Sky => ({ width: 312, height: 500, top: 12, bottom: bottomOf(named), left: 40, face }),
};

// 丸どうしの隙間。高さは件数を表すので、重なりを避けるために上下へ動かすのは、driftまでにする。
const spacing = { gap: 4, drift: 40 };
// 丸の下に添える名前。長い名前は、描くときに途中で切る。
const caption = { max: 96, height: 14 };
// 列の幅の下限と、左右の余白。
const lane = { least: 64, padding: 4, step: 12 };

// 11pxの文字で書いたときの、おおよその幅。書体によって違うので、広めに見積もる。
export const captionWidth = (text: string) =>
  [...text].reduce((sum, letter) => sum + (/[A-Z@MWmw]/.test(letter) ? 9 : /[ijl1.-]/.test(letter) ? 4.5 : 7), 6);

// labelは、丸の下に添える名前。
type Item = { value: number; label?: string };
// gapは手前の列との間隔、leastは幅の下限。
export type Lane = { gap: number; least?: number; items: Item[] };
type Placement = { x: number; y: number; radius: number; caption: number };

// 高さyに置くとき、すでに置いたものに触れないために、横に最低限離す距離。触れない高さなら0。
const clearance = (y: number, spot: Omit<Placement, 'x' | 'y'>, other: Placement) => {
  // 円どうしの中心が縦にdyずれているときの、横の距離。
  const chord = (reach: number, dy: number) => (dy < reach ? Math.sqrt(reach ** 2 - dy ** 2) : 0);
  const underneath = (circle: { y: number; radius: number }, named: Omit<Placement, 'x'>) => {
    if (named.caption === 0) return 0;
    const middle = named.y + named.radius + caption.height / 2;
    const side = chord(circle.radius + 1, Math.max(0, Math.abs(circle.y - middle) - caption.height / 2));
    return side && side + named.caption / 2;
  };
  const beside =
    spot.caption > 0 && other.caption > 0 && Math.abs(y + spot.radius - other.y - other.radius) < caption.height
      ? (spot.caption + other.caption) / 2 + spacing.gap
      : 0;
  return Math.max(
    chord(spot.radius + other.radius + spacing.gap, Math.abs(y - other.y)),
    underneath({ y, radius: spot.radius }, other),
    underneath(other, { y, ...spot }),
    beside,
  );
};

type Search = { reach: number; highest: number; lowest: number; wanted: number };

// 置きたい高さからいちばん近い空き。横の位置は、列の中央からの距離。高さは件数を表すので、横へ逃がすほうを選びやすくする。
const nearest = (
  spot: Omit<Placement, 'x' | 'y'>,
  placed: Placement[],
  { reach, highest, lowest, wanted }: Search,
): Placement | undefined => {
  let best: { x: number; y: number; cost: number } | undefined;
  for (let step = 0; step <= spacing.drift && (!best || step * 2 < best.cost); step += 4) {
    for (const y of step === 0 ? [wanted] : [wanted - step, wanted + step]) {
      if (y < highest || y > lowest) continue;
      const blocked = placed.flatMap((other) => {
        const away = clearance(y, spot, other);
        return away > 0 ? [{ from: other.x - away, to: other.x + away }] : [];
      });
      // 真ん中から左右へ、ふさがっている区間を飛び越えていく。
      for (const side of [-1, 1]) {
        let x = 0;
        for (;;) {
          const block = blocked.find(({ from, to }) => x > from + 0.01 && x < to - 0.01);
          if (!block || Math.abs(x) > reach) break;
          x = side < 0 ? block.from : block.to;
        }
        const cost = step * 2 + Math.abs(x);
        if (Math.abs(x) <= reach && (!best || cost < best.cost)) best = { x, y, cost };
      }
    }
  }
  return best && { x: best.x, y: best.y, ...spot };
};

// 対数の目盛り。10倍ごとから始めて、2本以上になるまで細かくする。
const scaleMarks = (low: number, high: number) => {
  const marks = [[1], [1, 2, 5], [1, 1.5, 2, 3, 5, 7]].map((steps) => {
    const values: number[] = [];
    for (let power = 1; power <= high; power *= 10) values.push(...steps.map((step) => step * power));
    return values.filter((value) => Number.isInteger(value) && value >= low && value <= high);
  });
  return marks.find((values) => values.length >= 2) ?? marks.at(-1) ?? [];
};

// 列ごとに、値の大きさを高さ (対数) にして丸を浮かべ、下に名前を添える。重なるときは、いちばん近い空きに逃がす。
// 値は列ごとに大きい順に渡す。列の幅は、全員が名前つきで入るまで広げる。図の幅を超えるときは、scrollsなら図を広げ、でなければundefinedを返す。
// 位置と直径と名前の幅は、図の幅と高さに対する割合で返す。
export const float = (lanes: Lane[], sky: Sky, scrolls: boolean) => {
  const values = lanes.flatMap(({ items }) => items.map(({ value }) => value));
  if (values.length === 0) return { width: sky.width, lanes: [], ticks: [] };
  const [low, high] = [Math.min(...values), Math.max(...values)];
  // 値がほとんど同じときに、わずかな差を大きく見せない。
  const range = Math.max(Math.log(high / low), Math.log(3));
  const riseOf = (value: number) => Math.log(value / low) / range;
  const [ceiling, floor] = [sky.top, sky.height - sky.bottom];

  const fill = (items: Item[], span: number) => {
    const placed: Placement[] = [];
    for (const { value, label: text } of items) {
      const radius = (sky.face.min + (sky.face.max - sky.face.min) * riseOf(value) ** 1.6) / 2;
      const label = text === undefined ? 0 : Math.min(span, caption.max, captionWidth(text));
      const [highest, lowest] = [ceiling + radius, floor - radius - (label && caption.height)];
      const wanted = lowest - riseOf(value) * (lowest - highest);
      const reach = Math.max(0, (span - Math.max(radius * 2, label)) / 2);
      const spot = nearest({ radius, caption: label }, placed, { reach, highest, lowest, wanted });
      if (!spot) return undefined;
      placed.push(spot);
    }
    return placed;
  };

  const across = sky.width - sky.left - lanes.reduce((sum, { gap }) => sum + gap, 0);
  const filled: { gap: number; span: number; spots: Placement[] }[] = [];
  let used = 0;
  for (const { gap, least = lane.least, items } of lanes) {
    let span = least;
    let spots = fill(items, span - lane.padding * 2);
    for (; !spots; spots = fill(items, span - lane.padding * 2)) {
      span += lane.step;
      if (!scrolls && used + span > across) return undefined;
    }
    used += span;
    filled.push({ gap, span, spots });
  }
  if (!scrolls && used > across) return undefined;
  const width = sky.width + Math.max(0, used - across);
  // 余った幅は等しく分ける。狭い列でも、名前が途中で切れにくくなる。
  const spare = Math.max(0, across - used) / filled.length;
  const percentOf = (value: number) => round((value / width) * 100);
  let x = sky.left;
  return {
    width,
    lanes: filled.map(({ gap, span, spots: tight }, index) => {
      const left = x + gap;
      const wide = span + spare;
      x = left + wide;
      const spots = fill(lanes[index]?.items ?? [], wide - lane.padding * 2) ?? tight;
      return {
        left: percentOf(left),
        width: percentOf(wide),
        spots: spots.map((spot): Spot => [
          percentOf(left + wide / 2 + spot.x),
          round((spot.y / sky.height) * 100),
          percentOf(spot.radius * 2),
          percentOf(spot.caption),
        ]),
      };
    }),
    ticks: scaleMarks(low, high).map((value) => ({
      value,
      at: round(((floor - riseOf(value) * (floor - ceiling)) / sky.height) * 100),
    })),
  };
};

// スタンプを積もらせる図の寸法 (px)。日付の行は含めない。CSS (lists.css) と揃える。
export const grounds = {
  wide: (_columns: number) => ({ width: 1088, height: 420 }),
  // 横に送って見る。
  narrow: (columns: number) => ({ width: Math.max(312, columns * 48), height: 360 }),
};
const block = { min: 18, max: 112, gap: 3, stride: 4 };

// 件数に面積を比例させた四角を、自分の列の上に、大きいものから順に積もらせる。隙間があれば、小さいものが入る。
// 列の真ん中から、隣の列の真ん中までは横へずれてよい。位置は左上で、図の幅と高さに対する割合で返す。
export const pile = (
  items: { column: number; count: number }[],
  columns: number,
  { width, height }: { width: number; height: number },
) => {
  const most = Math.max(1, ...items.map(({ count }) => count));
  const order = items.map((_, index) => index).toSorted((a, b) => (items[b]?.count ?? 0) - (items[a]?.count ?? 0));
  const across = width / columns;
  const stack = (largest: number) => {
    // yは、床からの高さ。
    const placed: { x: number; y: number; size: number }[] = [];
    for (const index of order) {
      const { column, count } = items[index] ?? { column: 0, count: 0 };
      const size = Math.max(block.min, largest * Math.sqrt(count / most));
      const center = (column + 0.5) * across;
      let best: { x: number; y: number; cost: number } | undefined;
      for (let shift = 0; shift <= Math.max(across, size / 2); shift += block.stride) {
        for (const x of shift === 0 ? [center] : [center - shift, center + shift]) {
          const left = Math.min(Math.max(0, x - size / 2), width - size);
          const blocked = placed.filter(
            (other) => left < other.x + other.size + block.gap && other.x < left + size + block.gap,
          );
          let y = 0;
          for (
            let hit;
            (hit = blocked.find((other) => y < other.y + other.size + block.gap && other.y < y + size + block.gap));
          ) {
            y = hit.y + hit.size + block.gap;
          }
          const cost = y + shift * 0.8;
          if (!best || cost < best.cost) best = { x: left, y, cost };
        }
      }
      if (!best || best.y + size > height) return undefined;
      placed.push({ x: best.x, y: best.y, size });
    }
    return placed;
  };
  let placed: ReturnType<typeof stack>;
  for (let largest = Math.min(block.max, height); !placed && largest > block.min; largest *= 0.92)
    placed = stack(largest);
  const result = new Array<Block | undefined>(items.length).fill(undefined);
  placed?.forEach(({ x, y, size }, at) => {
    result[order[at] ?? 0] = [
      round((x / width) * 100),
      round(((height - y - size) / height) * 100),
      round((size / width) * 100),
    ];
  });
  return result;
};
