import { expect, test } from 'bun:test';
import { arrangeDesks, deskWidths, hallMargin, hallsOf, seats, setDesk } from '@/server/desks';
import { captionWidth } from '@/server/layout';

const names = [
  '@a',
  '@SysAd',
  '@workshop_31_spring_07',
  '@retreat31fall',
  '@架空の道具研究会2031',
  '@VeryLongGroupNameOfSome1',
];

test('円卓の名前は、折り返しても欠けず、席にも卓の縁にもかからない', () => {
  for (const name of names)
    for (const seated of [0, 1, 5, 12, seats]) {
      const { label, font, ring } = setDesk(name, seated, 0);
      expect(label.join('').replace(/\s/g, '')).toBe(name);
      const inside = seated > 0 ? ring - 14 : ring;
      const height = label.length * font * 1.25 + 16;
      label.forEach((line, index) => {
        const width = ((captionWidth(line) - 6) * font) / 11;
        const top = index * font * 1.25 - height / 2;
        const reach = Math.max(Math.abs(top), Math.abs(top + font * 1.25));
        expect([name, seated, Math.hypot(width / 2, reach) <= inside]).toEqual([name, seated, true]);
      });
    }
  // 短い単語は、途中で折り返さない。
  expect(setDesk('@retreat31fall', 5, 0).label).toEqual(['@retreat31fall']);
  expect(setDesk('@workshop_31_spring_07', 5, 0).label).toEqual(['@workshop_', '31_spring_07']);
});

test('席は隣と重ならず、座りきらない人を、点で1人ずつ表す', () => {
  for (const seated of [1, 2, 7, 13, seats]) {
    const { ring, radius } = setDesk('@a', seated, 0);
    if (seated > 1) expect(2 * ring * Math.sin(Math.PI / seated)).toBeGreaterThan(28);
    expect(radius).toBeCloseTo(ring + 14, 0);
  }
  let last = 0;
  for (const standing of [1, 30, 100, 330, 900]) {
    const { ring, radius, crowd } = setDesk('@a', seats, standing);
    expect(crowd.reduce((sum, [, dots]) => sum + dots, 0)).toBe(standing);
    for (const [distance, dots] of crowd) {
      expect(distance - 3).toBeGreaterThan(ring + 14);
      expect(distance + 3).toBeLessThanOrEqual(radius + 0.1);
      expect(dots).toBeGreaterThan(0);
    }
    // 人が多いほど大きい。狭い画面にも入る。
    expect(radius).toBeGreaterThanOrEqual(last);
    expect(radius * 2 + hallMargin * 2).toBeLessThan(deskWidths[0] ?? 0);
    last = radius;
  }
});

test('全員が別のグループにも入っているグループは、そのグループの会場に入れる', () => {
  const set = (...ids: number[]) => new Set(ids.map(String));
  const [everyone, attendees, staff] = [set(1, 2, 3, 4, 5, 6, 7, 8), set(1, 2, 3, 4, 5, 6), set(5, 6, 7)];
  // 1つの班が2つの会場に入るときは、ほかの班も多く入っているほうへ集める。
  expect(hallsOf([set(1, 2), set(3, 4), set(5, 6), attendees, staff, set(9)])).toEqual([
    3,
    3,
    3,
    undefined,
    undefined,
    undefined,
  ]);
  // 会場の中の会場は、外側にまとめる。
  expect(hallsOf([set(1, 2), set(1, 2, 3), attendees, set(9), set(10), set(11)])).toEqual([
    2,
    2,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
  // 1人だけのグループと、ほとんどを含むグループでは、まとめない。
  expect(hallsOf([set(1), attendees])).toEqual([undefined, undefined]);
  expect(hallsOf([set(1, 2), set(3, 4), set(5, 6), everyone])).toEqual([undefined, undefined, undefined, undefined]);
});

// 班を持つ会場が2つと、ほかのグループ。
const radii = Array.from({ length: 48 }, (_, index) => 50 + ((index * 37) % 60));
const halls = radii.map((_, index) => (index > 2 && index < 16 ? 30 : index > 20 && index < 24 ? 20 : undefined));

for (const width of deskWidths)
  test(`円卓は、図の幅からはみ出さず、重ならず、同じ会場のものは隣り合う (幅${width})`, () => {
    const { height, spots } = arrangeDesks(radii, halls, width);
    const desks = spots.map(([x, y], index) => ({ x, y, radius: radii[index] ?? 0, hall: halls[index] ?? index }));
    const slack = 0.3;
    for (const { x, y, radius } of desks) {
      expect(Math.abs(x) + radius).toBeLessThan(width / 2 + slack);
      expect(y - radius).toBeGreaterThan(-slack);
      expect(y + radius).toBeLessThan(height + slack);
    }
    const apart = (a: (typeof desks)[number], b: (typeof desks)[number]) =>
      Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
    const hosts = new Set<number>(halls.filter((hall) => hall !== undefined));
    desks.forEach((desk, index) => {
      for (const other of desks.slice(index + 1)) {
        // 会場の地面は円卓の外へ広がる。別のものの地面や席に、かからないようにする。
        const ground = [desk, other].filter(({ hall }) => hosts.has(hall)).length * hallMargin;
        expect(apart(desk, other)).toBeGreaterThan((desk.hall === other.hall ? 0 : ground) + 4);
      }
    });
    // 地面どうしが重なって、1つの形につながっている。
    for (const host of hosts) {
      const members = desks.filter(({ hall }) => hall === host);
      const joined = new Set(members.slice(0, 1));
      for (const one of joined) for (const other of members) if (apart(one, other) < hallMargin * 2) joined.add(other);
      expect(joined.size).toBe(members.length);
    }
    // 渡した順に、上から並ぶ。
    const average = (from: number, to: number) =>
      spots.slice(from, to).reduce((sum, [, y]) => sum + y, 0) / (to - from);
    expect(average(0, 3)).toBeLessThan(average(40, 48));
  });

test('円卓が1つもないときも、1つだけのときも、計算できる', () => {
  expect(arrangeDesks([50], [undefined], 640)).toEqual({ height: 100, spots: [[0, 50]] });
  expect(arrangeDesks([], [], 640).spots).toEqual([]);
});
