import type { Counted } from './db/stats';

// 期間全体での割合から見込まれる数の、この倍以上使われたものだけを選ぶ。いつも多いスタンプは、どの日にも出てしまう。
const least = 1.5;
// 1人や2人が続けて押したものは、その日の空気ではない。
const people = 3;

export type Standout = { id: string; count: number; times: number };

// 刻みごとに、ふだんより目立って多く使われたものから順に選ぶ。足りない分は、多く使われたものから補う。
// 使った人が多く、ふだんとの差が大きいものほど前に置く。
export const standouts = (rows: Counted[], length: number, sizeOf: (total: number, most: number) => number) => {
  const totals = new Array<number>(length).fill(0);
  const usual = new Map<string, number>();
  const groups = Array.from({ length }, (): Counted[] => []);
  for (const row of rows) {
    totals[row.bucket] = (totals[row.bucket] ?? 0) + row.count;
    usual.set(row.id, (usual.get(row.id) ?? 0) + row.count);
    groups[row.bucket]?.push(row);
  }
  const all = totals.reduce((sum, value) => sum + value, 0);
  const most = Math.max(...totals);
  return groups.map((group, index) => {
    const total = totals[index] ?? 0;
    const items = group.map((row) => {
      const times = row.count / ((total * (usual.get(row.id) ?? 0)) / all);
      const special = times >= least && row.people >= people;
      return { id: row.id, count: row.count, times, score: special ? row.people * Math.log(times) : 0 };
    });
    items.sort((a, b) => b.score - a.score || b.count - a.count || (a.id < b.id ? -1 : 1));
    return {
      count: total,
      items: items
        .slice(0, total && sizeOf(total, most))
        .map(({ id, count, times }): Standout => ({ id, count, times })),
    };
  });
};
