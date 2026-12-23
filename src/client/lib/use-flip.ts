import { useLayoutEffect, useRef } from 'preact/hooks';
import { easeOut, isStill } from './motion';

type Place = { left: number; top: number; width: number; height: number };

const placeOf = (item: Element): Place => item.getBoundingClientRect();

// 並びが変わったとき、同じもの (data-keyが同じ要素) を元の場所から新しい場所まで動かす。何が上がって何が下がったかを目で追える。
// 動かすのはtransformとopacityだけにして、配置の計算をやり直さない。
export const useFlip = <T extends HTMLElement>(data: unknown) => {
  const root = useRef<T>(null);
  const places = useRef<Map<string, Place> | undefined>(undefined);
  const drawn = useRef(data);
  const running = useRef(new Map<string, Animation>());
  useLayoutEffect(() => {
    const container = root.current;
    if (!container || (places.current && drawn.current === data)) return;
    drawn.current = data;
    const items = [...container.querySelectorAll<HTMLElement>('[data-key]')];
    const keyOf = (item: HTMLElement) => item.dataset.key ?? '';

    // 動いている途中で次の並びが届いたら、いま見えている場所から向きを変える。
    const moving = new Map<string, Place>();
    for (const item of items) if (running.current.has(keyOf(item))) moving.set(keyOf(item), placeOf(item));
    for (const animation of running.current.values()) animation.cancel();
    running.current.clear();

    const base = placeOf(container);
    const next = new Map<string, Place>();
    for (const item of items) {
      const { left, top, width, height } = placeOf(item);
      next.set(keyOf(item), { left: left - base.left, top: top - base.top, width, height });
    }
    const before = places.current;
    places.current = next;
    // 読み込み中の枠から替わったときは、動かす元がない。
    if (!before?.size || isStill()) return;
    // ほとんどが入れ替わるとき (次のページなど) に浮かび上がらせると、全体が一度消えたように見える。
    const kept = items.filter((item) => before.has(keyOf(item))).length;
    const arriving = kept * 2 > items.length;

    for (const item of items) {
      const key = keyOf(item);
      const to = next.get(key);
      if (!to) continue;
      const old = before.get(key);
      const shown = moving.get(key);
      const from = old &&
        shown && {
          left: old.left + shown.left - base.left - to.left,
          top: old.top + shown.top - base.top - to.top,
          width: shown.width,
          height: shown.height,
        };
      const start = from ?? old;
      // 画面の外のものまで動かすと、量が多いときに重くなる。
      if (base.top + to.top > innerHeight && (!start || base.top + start.top > innerHeight)) continue;
      if (!start) {
        if (arriving) item.animate([{ opacity: 0 }, {}], { duration: 200, easing: easeOut });
        continue;
      }
      if (start.left === to.left && start.top === to.top && start.width === to.width) continue;
      const scale = `scale(${start.width / to.width || 1}, ${start.height / to.height || 1})`;
      const animation = item.animate(
        [
          {
            transformOrigin: '0 0',
            transform: `translate(${start.left - to.left}px, ${start.top - to.top}px) ${scale}`,
          },
          { transformOrigin: '0 0', transform: 'none' },
        ],
        { duration: 450, easing: easeOut },
      );
      running.current.set(key, animation);
      animation.onfinish = () => running.current.delete(key);
    }
  }, [data]);
  return root;
};
