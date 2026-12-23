import { float, skies } from './layout';

// 顔を描く人数。多いほうから順に、全員にIDを付けて置けるかを試す。
const sizes = [100, 88, 78, 70, 63, 57, 52, 47, 42, 37, 32, 27, 22, 17, 12, 8, 4, 2, 1];
// 列の数。これより多いときは、描く人の少ない学年を1つの列にまとめる。
const columns = 10;
// 列の間隔 (px)。学部、修士、博士の間は広く空ける。
const gaps = { near: 6, far: 22 };

// 新しい学年から並べ、学部、修士、博士の順にする。学年に入らない人とBotは最後に置く。まとめた列 (null) はその手前。
const orderOf = (section: string | null): [course: number, year: number] => {
  if (section === null) return [4, 0];
  const [, year, course = ''] = /^@(\d+)([A-Z])$/.exec(section) ?? [];
  if (year && 'BMD'.includes(course)) return ['BMD'.indexOf(course), -Number(year)];
  return [{ その他: 5, Bot: 6 }[section] ?? 3, 0];
};

type Person = { count: number; section: string; user: { name: string } };

// 描く人のいる学年を列にする。どの列にも入らない人がいると、列の合計が全体と合わないので、残りも1つの列にする。
const lanesOf = <T extends Person>(everyone: T[], drawn: T[]) => {
  const drawnIn = Map.groupBy(drawn, ({ section }) => section);
  const kept = [...drawnIn.keys()]
    .toSorted((a, b) => (drawnIn.get(b)?.length ?? 0) - (drawnIn.get(a)?.length ?? 0))
    .slice(0, columns);
  let rest = [...new Set(everyone.map(({ section }) => section))].filter((section) => !kept.includes(section));
  if (rest.length > 0 && kept.length === columns) rest = [...rest, ...kept.splice(-1)];
  // 1つだけなら、まとめずにその名前で出す。
  if (rest.length === 1) kept.push(...rest);
  const laneOf = (section: string) => (kept.includes(section) ? section : null);
  const people = Map.groupBy(drawn, ({ section }) => laneOf(section));
  const lanes = [...kept, ...(rest.length > 1 ? [null] : [])]
    .map((name) => ({ name, order: orderOf(name), people: people.get(name) ?? [] }))
    .toSorted(
      (a, b) => a.order[0] - b.order[0] || a.order[1] - b.order[1] || (a.name ?? '').localeCompare(b.name ?? ''),
    )
    .map((lane, index, all) => ({
      ...lane,
      gap: index === 0 ? 0 : all[index - 1]?.order[0] === lane.order[0] ? gaps.near : gaps.far,
      items: lane.people.map(({ count, user }) => ({ value: count, label: `@${user.name}` })),
    }));
  return { lanes, laneOf };
};

// 件数の多い順に渡した人を、学年ごとの列に浮かべる。namedは、列に学年の名前を書くか。
export const arrangeCrowd = <T extends Person>(everyone: T[], named: boolean) => {
  for (const size of sizes) {
    const { lanes, laneOf } = lanesOf(everyone, everyone.slice(0, size));
    const wide = float(lanes, skies.wide(named), false);
    const narrow = wide && float(lanes, skies.narrow(named), true);
    if (wide && narrow) return { lanes, laneOf, wide, narrow };
  }
  return undefined;
};
