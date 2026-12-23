import type { Box } from '@/shared/types';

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
