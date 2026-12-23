import type { Desk } from '@/shared/types';
import { captionWidth } from './layout';

// 円卓を並べる図の寸法。長さは、広い画面でのpx。狭い画面では、CSS (lists.css) の--unitの分だけ縮める。
const seat = { size: 28, pitch: 31, most: 20 };
// 席に座りきらない人を表す点。席の外側の輪に並べる。
const dot = { size: 6, pitch: 10, rings: 4 };
const fonts = [20, 18, 16, 15, 14, 13, 12];
// 同じ会場の円卓の間隔、別のものとの間隔、会場の地面が円卓の外へ広がる長さ。CSS (lists.css) と揃える。
const gap = { near: 5, far: 5 };
export const hallMargin = 10;
// 図の幅。狭い画面では0.86倍に縮めて描くので、幅288pxに335の図が入る。
export const deskWidths = [335, 640, 860, 1080, 1280];

export const seats = seat.most;

const round = (value: number) => Math.round(value * 10) / 10;

const textWidth = (text: string, font: number) => ((captionWidth(text) - 6) * font * 1.1) / 11;

const segmenter = new Intl.Segmenter('ja', { granularity: 'word' });
// 名前を折り返してよいところ。区切り記号の後ろと、日本語の単語の間。長い英単語は、大文字の前でも折り返す。
const wordsOf = (name: string) =>
  name.split(/(?<=[-_\s])/).flatMap((part) => {
    if (/[^\x20-\x7e]/.test(part)) return [...segmenter.segment(part)].map(({ segment }) => segment);
    return part.length > 10 ? part.split(/(?<=\w)(?=[A-Z][a-z])/) : [part];
  });

// 名前を折り返して、いちばん小さい円に収める。単語の途中では、よほど長くなければ折り返さない。
const wrap = (name: string, font: number) => {
  const words = wordsOf(name);
  const longest = Math.max(...words.map((word) => textWidth(word, font)));
  let best: { lines: string[]; radius: number } | undefined;
  for (let limit = Math.min(font * 11, Math.max(font * 3, longest)); limit <= font * 12; limit += font / 2) {
    const lines = [''];
    for (const word of words)
      for (const part of textWidth(word, font) > limit ? word : [word]) {
        const line = lines.at(-1) ?? '';
        if (line === '' || textWidth(line + part, font) <= limit) lines[lines.length - 1] = line + part;
        else lines.push(part);
      }
    // 名前の下に人数を書く。
    const half = (lines.length * font * 1.25 + 16) / 2;
    const reach = (top: number, height: number, text: string, size: number) =>
      Math.hypot(textWidth(text, size) / 2, Math.max(Math.abs(top), Math.abs(top + height)));
    const radius = Math.max(
      half,
      ...lines.map((line, index) => reach(index * font * 1.25 - half, font * 1.25, line.trimEnd(), font)),
      reach(half - 16, 16, '000人', 11),
    );
    if (!best || radius < best.radius - 0.5) best = { lines, radius };
  }
  return best ?? { lines: [name], radius: 0 };
};

// 座る人数に合わせた大きさの円卓。名前は、真ん中の空きに入るいちばん大きい文字で書く。
export const setDesk = (
  name: string,
  seated: number,
  standing: number,
): Pick<Desk, 'label' | 'font' | 'ring' | 'radius' | 'crowd'> => {
  const around = (seated * seat.pitch) / (2 * Math.PI);
  const inside = 5 + seat.size / 2;
  const wrapped = fonts.map((font) => ({ font, ...wrap(name, font) }));
  const { font, lines, radius } = wrapped.find((text) => text.radius + inside <= around) ??
    wrapped.at(-1) ?? { font: 12, lines: [name], radius: 0 };
  const ring = Math.max(around, radius + inside);
  const edge = seated > 0 ? ring + seat.size / 2 : radius + 5;
  const radii: number[] = [];
  const first = edge + 4 + dot.size / 2;
  // 立っている人が多いときは、輪を増やしすぎず、間を詰める。
  const room = () => radii.reduce((sum, value) => sum + 2 * Math.PI * value, 0);
  while (standing > 0 && radii.length < dot.rings && room() < standing * dot.pitch)
    radii.push(first + radii.length * dot.pitch);
  let left = standing;
  const whole = room();
  const crowd = radii.map((value, index): [number, number] => {
    const dots =
      index === radii.length - 1 ? left : Math.min(left, Math.round((standing * 2 * Math.PI * value) / whole));
    left -= dots;
    return [round(value), dots];
  });
  return {
    label: lines.map((line) => line.trimEnd()),
    font,
    ring: round(ring),
    radius: round((radii.at(-1) ?? edge - dot.size / 2) + dot.size / 2),
    crowd,
  };
};

// 全員が別のグループにも入っているとき、そのグループを会場にする。会場の中の会場は、外側にまとめる。
// いくつもあれば、ほかのグループも多く入っているほうを選ぶ。同じ催しの班が、1つの会場に揃いやすい。
export const hallsOf = (groups: ReadonlySet<string>[]) => {
  const guests = groups.map((host) =>
    groups.flatMap((group, at) => (group.size > 1 && group.size < host.size && group.isSubsetOf(host) ? [at] : [])),
  );
  // ほとんどのグループを含む大きなグループは、まとまりを表さない。
  const hosts = guests
    .map((inside, at) => ({ at, inside }))
    .filter(({ inside }) => inside.length > 0 && inside.length <= Math.max(1, groups.length / 2))
    .toSorted((a, b) => b.inside.length - a.inside.length || (groups[a.at]?.size ?? 0) - (groups[b.at]?.size ?? 0));
  const outer = groups.map((_, index) => hosts.find(({ inside }) => inside.includes(index))?.at);
  const top = (index: number): number => {
    const next = outer[index];
    return next === undefined ? index : top(next);
  };
  return outer.map((next, index) => (next === undefined ? undefined : top(index)));
};

type Circle = { x: number; y: number; radius: number };

const hits = (a: Circle, b: Circle, between: number) =>
  Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius + between - 0.01;

// 会場の円卓を、中心のグループの周りに、近いところから詰める。幅を超えたら縦に伸ばす。
const gatherAround = (radii: number[], width: number) => {
  const placed: Circle[] = [];
  for (const radius of radii) {
    let best: (Circle & { cost: number }) | undefined;
    if (placed.length === 0) best = { x: 0, y: 0, radius, cost: 0 };
    for (const other of placed) {
      for (let step = 0; step < 48; step++) {
        const angle = (step / 48) * 2 * Math.PI - Math.PI / 2;
        const reach = other.radius + radius + gap.near;
        const [x, y] = [other.x + reach * Math.cos(angle), other.y + reach * Math.sin(angle)];
        const spot = { x, y, radius, cost: Math.hypot(x, y) - radius };
        if (best && spot.cost >= best.cost - 0.01) continue;
        const left = Math.min(x - radius, ...placed.map((circle) => circle.x - circle.radius));
        const right = Math.max(x + radius, ...placed.map((circle) => circle.x + circle.radius));
        if (right - left > width || placed.some((circle) => hits(circle, spot, gap.near))) continue;
        best = spot;
      }
    }
    // 真下には必ず空きがある。
    placed.push(best ?? { x: 0, y: Math.max(...placed.map((circle) => circle.y + circle.radius)) + radius, radius });
  }
  return placed;
};

// 円卓を、渡した順に上から詰める。同じ会場のものは、固まりのまま動かす。位置は、図の中央の上からの距離で返す。
export const arrangeDesks = (radii: number[], halls: (number | undefined)[], width: number) => {
  const units: { members: number[]; margin: number }[] = [];
  radii.forEach((_, index) => {
    const host = halls[index] ?? index;
    if (units.some(({ members }) => members.includes(index))) return;
    const guests = halls.flatMap((hall, at) => (hall === host ? [at] : []));
    units.push({ members: [host, ...guests], margin: guests.length > 0 ? hallMargin : 0 });
  });
  const placed: Circle[] = [];
  const spots = new Array<{ x: number; y: number }>(radii.length).fill({ x: 0, y: 0 });
  for (const { members, margin } of units) {
    const cluster = gatherAround(
      members.map((index) => radii[index] ?? 0),
      width - margin * 2,
    ).map((circle) => ({ ...circle, radius: circle.radius + margin }));
    const edge = (side: (circle: Circle) => number) => Math.min(...cluster.map(side));
    const [left, right] = [-edge(({ x, radius }) => x - radius), -edge(({ x, radius }) => -x - radius)];
    const top = -edge(({ y, radius }) => y - radius);
    let best: { x: number; y: number; cost: number } | undefined;
    for (let x = left; x <= Math.max(left, width - right); x += 6) {
      let y = top;
      for (let moved = true; moved;) {
        moved = false;
        for (const circle of cluster) {
          for (const other of placed) {
            const reach = circle.radius + other.radius + gap.far;
            const away = Math.abs(circle.x + x - other.x);
            if (away >= reach || Math.abs(circle.y + y - other.y) >= Math.sqrt(reach ** 2 - away ** 2) - 0.01) continue;
            y = other.y + Math.sqrt(reach ** 2 - away ** 2) - circle.y;
            moved = true;
          }
        }
      }
      // 上から左から読めるように、同じくらいの高さなら左に置く。
      const cost = y - top + x * 0.05;
      if (!best || cost < best.cost) best = { x, y, cost };
    }
    const { x: across, y: down } = best ?? { x: 0, y: 0 };
    cluster.forEach((circle, at) => {
      const circleAt = { ...circle, x: circle.x + across, y: circle.y + down };
      placed.push(circleAt);
      spots[members[at] ?? 0] = circleAt;
    });
  }
  const [left, right] = [
    Math.min(...placed.map(({ x, radius }) => x - radius)),
    Math.max(...placed.map(({ x, radius }) => x + radius)),
  ];
  return {
    height: Math.ceil(Math.max(0, ...placed.map(({ y, radius }) => y + radius))),
    spots: spots.map(({ x, y }): [number, number] => [round(x - (left + right) / 2), round(y)]),
  };
};
