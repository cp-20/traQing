// 図の枠に入れる範囲。横は時刻、縦は0からmaxまで。rateは、縦の1が時間あたりいくつかを表す。
// 1時間ごとの数と1日ごとの数を同じ縦の軸に置くために、時間あたりの数に直して比べる。
export type Frame = { start: number; end: number; max: number; rate: number };

// 進み具合 (0から1) ごとの、見えている範囲。
export type Camera = (progress: number) => Frame;

const between = (from: number, to: number, progress: number) => from * (to / from) ** progress;

// 倍率を一定の割合で変える。幅をそのまま足し引きすると、引くときは始めだけ、寄るときは終わりだけ速くなる。
export const cameraBetween = (from: Frame, to: Frame): Camera => {
  const [wide, next] = [from.end - from.start, to.end - to.start];
  return (progress) => {
    const width = between(wide, next, progress);
    const moved = wide === next ? progress : (width - wide) / (next - wide);
    const start = from.start + (to.start - from.start) * moved;
    return {
      start,
      end: start + width,
      max: between(from.max * from.rate, to.max * to.rate, progress),
      rate: 1,
    };
  };
};

// 遠く離れた範囲へ動くときに、間を飛ばす時間。隣り合っているものとして動かす。
export const gapBetween = (from: Frame, to: Frame) => {
  const least = Math.max(from.end - from.start, to.end - to.start) * 0.1;
  if (to.start > from.end) return Math.max(0, to.start - from.end - least);
  return Math.min(0, to.end - from.start + least);
};

// ownの枠いっぱいに描いた図形を、viewの枠に置くときの、拡大と移動 (枠の幅と高さを1とする)。
export const placeIn = (own: Frame, view: Frame): [scaleX: number, scaleY: number, x: number, y: number] => {
  const width = view.end - view.start;
  const tall = (own.max * own.rate) / (view.max * view.rate);
  return [(own.end - own.start) / width, tall, (own.start - view.start) / width, 1 - tall];
};
