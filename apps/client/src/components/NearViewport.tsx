import { type FC, type ReactNode, Suspense, useEffect, useRef, useState } from 'react';

// プレイグラウンドでは最大1000行を扱うので、監視は1つにまとめる。
const callbacks = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

// スクロールで近づいたときだけ取得を開始し、画面外へ戻っても選択や展開状態を保つ。
export const useNearViewport = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    observer ??= new IntersectionObserver(
      (entries, current) => {
        for (const { target, isIntersecting } of entries) {
          if (!isIntersecting) continue;
          current.unobserve(target);
          callbacks.get(target)?.();
          callbacks.delete(target);
        }
      },
      { rootMargin: '160px' },
    );
    callbacks.set(node, () => setVisible(true));
    observer.observe(node);
    return () => {
      observer?.unobserve(node);
      callbacks.delete(node);
    };
  }, []);

  return { ref, visible };
};

export const NearViewport: FC<{ children: ReactNode; fallback: ReactNode }> = ({ children, fallback }) => {
  const { ref, visible } = useNearViewport<HTMLDivElement>();
  return visible ? <Suspense fallback={fallback}>{children}</Suspense> : <div ref={ref}>{fallback}</div>;
};
