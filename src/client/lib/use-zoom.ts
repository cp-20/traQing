import { useLayoutEffect, useRef } from 'preact/hooks';
import { easeOut, isStill } from './motion';

type Place = { x: number; y: number; width: number; height: number };

// 図の一部 (data-pathのある区画) へ入るときは、その場所から全体へ広げる。出るときは逆に、元の区画の大きさまで縮める。
// pathは、いま図の全体に出しているもの。contentは図の中身で、変わったときだけ区画の場所を測り直す。
// 指しているマスが変わって描き直すたびに測ると、重いうえに、動いている途中で打ち切ってしまう。
export const useZoom = <T extends HTMLElement>(path: string, content: unknown) => {
  const root = useRef<T>(null);
  const last = useRef<{ path: string; places: Map<string, Place> } | undefined>(undefined);
  useLayoutEffect(() => {
    const container = root.current;
    if (!container) return;
    // 場所は全体に対する割合なので、動いている途中で測っても変わらない。
    const base = container.getBoundingClientRect();
    const places = new Map<string, Place>();
    for (const item of container.querySelectorAll<HTMLElement>('[data-path]')) {
      const { left, top, width, height } = item.getBoundingClientRect();
      places.set(item.dataset.path ?? '', {
        x: (left - base.left) / base.width,
        y: (top - base.top) / base.height,
        width: width / base.width,
        height: height / base.height,
      });
    }
    const before = last.current;
    last.current = { path, places };
    if (!before || before.path === path || isStill()) return;
    const entered = before.places.get(path);
    const left = places.get(before.path);
    const from = entered
      ? `translate(${entered.x * 100}%, ${entered.y * 100}%) scale(${entered.width}, ${entered.height})`
      : left
        ? `scale(${1 / left.width}, ${1 / left.height}) translate(${-left.x * 100}%, ${-left.y * 100}%)`
        : 'none';
    for (const animation of container.getAnimations()) animation.cancel();
    container.animate(
      [
        { transformOrigin: '0 0', transform: from, opacity: 0.4 },
        { transformOrigin: '0 0', transform: 'none', opacity: 1 },
      ],
      { duration: 450, easing: easeOut },
    );
  }, [path, content]);
  return root;
};
