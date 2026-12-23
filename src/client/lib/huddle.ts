// 丸の中心の位置と、丸の直径を1としたときの、全体を囲む円の直径。位置は囲む円の中心からの距離で、直径を1とする。
export type Huddle = { size: number; spots: [x: number, y: number][] };

// 隣り合う丸の間の隙間。
const gap = 0.08;
const pitch = 1 + gap;

// k個の丸を輪に並べるときの、中心からの距離。内側の輪には触れないようにする。
const ringRadius = (count: number, inner: number | undefined) => {
  const around = count > 1 ? pitch / 2 / Math.sin(Math.PI / count) : 0;
  return inner === undefined ? around : Math.max(around, inner + pitch);
};

const radiiOf = (rings: number[]) => {
  const radii: number[] = [];
  for (const count of rings) radii.push(ringRadius(count, radii.at(-1)));
  return radii;
};

// 内側から順に、輪に並べる数の組み合わせ。5個までは1つの輪がいちばん小さい。
const candidates = (count: number, least = 1): number[][] => [
  [count],
  ...Array.from({ length: Math.min(6, Math.floor(count / 2)) }, (_, index) => index + 1)
    .filter((inner) => inner >= least)
    .flatMap((inner) => candidates(count - inner, inner + 1).map((outer) => [inner, ...outer])),
];

// 同じ大きさの丸 (20個くらいまで) を、中心を囲む輪に並べて、いちばん小さい円に収める。先に渡すものほど中心に近い。
// 大きさが同じなら、輪の多いほうを選んで中を埋める。
export const huddle = (count: number): Huddle => {
  const outer = (rings: number[]) => radiiOf(rings).at(-1) ?? 0;
  const rings = candidates(count).reduce((best, rings) => (outer(rings) < outer(best) + 1e-9 ? rings : best));
  const radii = radiiOf(rings);
  return {
    size: 1 + 2 * (radii.at(-1) ?? 0),
    spots: rings.flatMap((length, ring) => {
      // 2つは横に、3つ以上は上から並べる。
      const start = length === 2 ? Math.PI : -Math.PI / 2;
      return Array.from({ length }, (_, index): [number, number] => {
        const angle = start + (index / length) * Math.PI * 2;
        const radius = radii[ring] ?? 0;
        return [radius * Math.cos(angle), radius * Math.sin(angle)];
      });
    }),
  };
};
