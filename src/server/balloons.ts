import { dayOf } from '@/shared/time';
import { float, type Sky } from './layout';

// 風船を浮かべる図の寸法 (px)。下には、持っている人の顔と日付を置く。CSS (lists.css) と揃える。
const face = { min: 26, max: 64 };
export const balloonSkies = {
  wide: { width: 1088, height: 480, top: 8, bottom: 72, left: 40, face },
  narrow: { width: 312, height: 440, top: 8, bottom: 72, left: 36, face },
} satisfies Record<string, Sky>;

// 描く数。よく使われているものから順に、全部を置けるかを試す。
const sizes = [120, 100, 84, 72, 60, 50, 42, 35, 28, 22, 16, 10, 5, 2, 1];
// 1人分の幅の下限と、隣の人との間隔 (px)。
const holder = { least: 34, gap: 2 };

type Born = { count: number; creatorId: string; createdAt: number };

// 作った人と作った日が同じスタンプを、1人が持つ風船にまとめて、作られた順に並べる。よく使われているものほど高く上がる。
// スタンプは、よく使われているものから順に渡す。
export const arrangeBalloons = <T extends Born>(stamps: T[]) => {
  const keyOf = ({ creatorId, createdAt }: Born) => `${dayOf(createdAt)} ${creatorId}`;
  const totals = Map.groupBy(stamps, keyOf);
  for (const size of sizes) {
    const holders = [...Map.groupBy(stamps.slice(0, size), keyOf)]
      .map(([key, held]) => ({
        held,
        creatorId: held[0]?.creatorId ?? '',
        // 同じ日の人は、先に作った人から並べる。
        since: Math.min(...(totals.get(key) ?? []).map(({ createdAt }) => createdAt)),
        rest: (totals.get(key)?.length ?? 0) - held.length,
      }))
      .toSorted((a, b) => a.since - b.since);
    const lanes = holders.map(({ held }) => ({
      gap: holder.gap,
      least: holder.least,
      // 1回も使われていないものは、1回のものより低いところに置く。
      items: held.map(({ count }) => ({ value: count || 0.5 })),
    }));
    const wide = float(lanes, balloonSkies.wide, false);
    const narrow = wide && float(lanes, balloonSkies.narrow, true);
    if (wide && narrow) return { holders, wide, narrow };
  }
  return undefined;
};
