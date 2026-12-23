import { useLayoutEffect, useRef } from 'preact/hooks';
import type { Bucket } from '@/shared/period';
import { curve, smooth } from '../lib/chart';
import { type Camera, cameraBetween, type Frame, gapBetween, placeIn } from '../lib/camera';
import { easeOut, isStill } from '../lib/motion';

type Props = { frame: Frame; bucket: Bucket; counts: number[]; partial: number | null };

// 座標は、幅1000・高さ100の枠で書く。線の太さは、枠を引き伸ばしても変えない。
const across = 1000;

// 点が多いときは、曲線にしても見分けがつかない。
const smoothest = 62;

const drawing = ({ frame, bucket, counts, partial }: Props) => {
  const line = (values: number[], from = 0, to = values.length - 1) => {
    const points: [number, number][] = [];
    for (let index = from; index <= to; index++) {
      const value = values[index];
      if (value === undefined) continue;
      points.push([((index + 0.5) / counts.length) * across, 100 - (value / frame.max) * 100]);
    }
    return curve(points, counts.length <= smoothest);
  };
  const last = partial ?? counts.length - 1;
  // 途中の刻みは、まだ増えるので点線でつなぐ。
  const solid = partial === null ? last : Math.max(0, last - 1);
  const raw = line(counts, 0, solid);
  const average = smooth(counts, partial, bucket);
  const edge = (index: number) => (((index + 0.5) / counts.length) * across).toFixed(1);
  return [
    { name: 'chart-area', d: `${raw}L${edge(solid)} 100L${edge(0)} 100Z` },
    { name: 'chart-line chart-line-faint', d: average ? raw : '' },
    { name: 'chart-line chart-line-faint chart-line-partial', d: partial === null ? '' : line(counts, solid, last) },
    { name: 'chart-line', d: average ? line(average.values) : raw },
  ];
};

type Drawing = ReturnType<typeof drawing>;

const duration = 500;
const samples = 20;
const settle = (progress: number) => 1 - (1 - progress) ** 4;

const matrix = ([a, d, e, f]: ReturnType<typeof placeIn>) => `matrix(${a}, 0, 0, ${d}, ${e * across}, ${f * 100})`;

// カメラの動きに合わせて、図形を置き直す。始めと終わりだけを渡すと、間の拡大と移動がずれて、線が泳いで見える。
const follow = (element: Element, own: Frame, camera: Camera, opacity?: [number, number]) =>
  element.animate(
    Array.from({ length: samples + 1 }, (_, index) => {
      const progress = settle(index / samples);
      return {
        transform: matrix(placeIn(own, camera(progress))),
        ...(opacity && { opacity: opacity[0] + (opacity[1] - opacity[0]) * progress }),
      };
    }),
    { duration },
  );

// 期間が変わったら、前に見ていた範囲から、次に見る範囲へ動く。同じ範囲で中身だけが変わったら、線の形を変える。
export const TimeLines = (props: Props) => {
  const shapes = drawing(props);
  const root = useRef<SVGSVGElement>(null);
  const shown = useRef<{ frame: Frame; bucket: Bucket; length: number; shapes: Drawing }>(undefined);
  const moving = useRef<{ camera: Camera; since: number }>(undefined);
  const { frame, bucket, counts } = props;
  const key = shapes.map(({ d }) => d).join();
  useLayoutEffect(() => {
    const before = shown.current;
    shown.current = { frame, bucket, length: counts.length, shapes };
    const layer = root.current?.firstElementChild;
    for (const ghost of root.current?.querySelectorAll('[data-ghost]') ?? []) ghost.remove();
    for (const animation of layer?.getAnimations({ subtree: true }) ?? []) animation.cancel();
    if (!before || !layer || isStill()) return;

    const same = before.frame.start === frame.start && before.frame.end === frame.end;
    if (same && before.bucket === bucket && before.length === counts.length && CSS.supports('d', 'path("M0 0")')) {
      [...layer.children].forEach((path, index) => {
        const [from, to] = [before.shapes[index]?.d, shapes[index]?.d];
        if (from && to) path.animate([{ d: `path("${from}")` }, { d: `path("${to}")` }], { duration, easing: easeOut });
      });
      return;
    }

    const gap = gapBetween(before.frame, frame);
    const nearer = (own: Frame) => ({ ...own, start: own.start + gap, end: own.end + gap });
    // 動いている途中で変えたら、いま見えている範囲から動き直す。
    const elapsed = (performance.now() - (moving.current?.since ?? -Infinity)) / duration;
    const seen = (elapsed < 1 && moving.current?.camera(settle(elapsed))) || before.frame;
    const camera = cameraBetween(nearer(seen), frame);
    moving.current = { camera, since: performance.now() };
    const inside = before.bucket === bucket && frame.start <= before.frame.start && frame.end >= before.frame.end;
    follow(layer, frame, camera, inside ? undefined : [0, 1]);
    // 次の範囲に前の範囲が丸ごと入るときは、前の線がそのまま続きになる。
    if (inside) return;
    const ghost = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    ghost.dataset.ghost = '';
    for (const { name, d } of before.shapes) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('class', name);
      path.setAttribute('d', d);
      ghost.append(path);
    }
    root.current?.append(ghost);
    follow(ghost, nearer(before.frame), camera, [1, 0]).onfinish = () => ghost.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 形が変わったときだけ動かす
  }, [key]);
  return (
    <div class="chart-lines">
      <svg ref={root} viewBox={`0 0 ${across} 100`} preserveAspectRatio="none" aria-hidden="true">
        <g>
          {shapes.map(({ name, d }) => (
            <path key={name} class={name} d={d} />
          ))}
        </g>
      </svg>
    </div>
  );
};
