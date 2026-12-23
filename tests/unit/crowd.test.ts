import { expect, test } from 'bun:test';
import { arrangeCrowd } from '@/server/crowd';

// 学年ごとの人数から、件数の多い順に並んだ人を作る。
const crowdOf = (sizes: Record<string, number>, least = 1) =>
  Object.entries(sizes)
    .flatMap(([section, size], index) =>
      Array.from({ length: size }, (_, at) => ({
        section,
        count: Math.round(3000 / (at * 3 + index + 1)) + least,
        user: { name: `${section.replace(/\W/g, '')}_member${at}` },
      })),
    )
    .toSorted((a, b) => b.count - a.count);

const namesOf = (arranged: ReturnType<typeof arrangeCrowd>) => arranged?.lanes.map(({ name }) => name);

test('学年は、学部・修士・博士の順に新しいほうから並べ、課程の間を広く空ける', () => {
  const people = crowdOf({ Bot: 1, '@21D': 1, '@23B': 6, その他: 2, '@24M': 3, '@25B': 9, '@23M': 2, '@24B': 7 });
  const arranged = arrangeCrowd(people, true);
  expect(namesOf(arranged)).toEqual(['@25B', '@24B', '@23B', '@24M', '@23M', '@21D', 'その他', 'Bot']);
  const gaps = arranged?.wide.lanes.map(({ left }, index, all) => {
    const before = all[index - 1];
    return before ? Math.round(((left - before.left - before.width) / 100) * 1088) : 0;
  });
  expect(gaps).toEqual([0, 6, 6, 22, 6, 22, 22, 22]);
});

test('学年が多いときは、人の少ない学年を1つの列にまとめ、誰も図から漏らさない', () => {
  const sizes = Object.fromEntries(Array.from({ length: 16 }, (_, index) => [`@${26 - index}B`, 20 - index]));
  const people = crowdOf(sizes);
  const arranged = arrangeCrowd(people, true);
  const names = namesOf(arranged) ?? [];
  expect(names).toHaveLength(10);
  expect(names.at(-1)).toBeNull();
  expect(new Set(people.map(({ section }) => arranged?.laneOf(section)))).toEqual(new Set(names));
  // 多い順に描くので、描いた人より多い人が、描かれずに残ることはない。
  const drawn = arranged?.lanes.flatMap((lane) => lane.people) ?? [];
  expect(drawn.length).toBeGreaterThan(20);
  expect(Math.min(...drawn.map(({ count }) => count))).toBeGreaterThanOrEqual(people[drawn.length]?.count ?? 0);
});

test('描く人のいない学年も、残りの列に入れる。1つだけなら、その名前で出す', () => {
  const many = { '@25B': 60, '@24B': 60 };
  const few = (section: string) => ({ section, count: 1, user: { name: 'few' } });
  const people = crowdOf(many, 2);
  expect(namesOf(arrangeCrowd([...people, few('@20B')], true))).toEqual(['@25B', '@24B', '@20B']);
  expect(namesOf(arrangeCrowd([...people, few('@20B'), few('@19B')], true))).toEqual(['@25B', '@24B', null]);
});

test('誰もいないときも、1人だけのときも、計算できる', () => {
  expect(arrangeCrowd([], true)?.lanes).toEqual([]);
  expect(arrangeCrowd(crowdOf({ '@25B': 1 }), false)?.wide.lanes[0]?.spots).toHaveLength(1);
});
