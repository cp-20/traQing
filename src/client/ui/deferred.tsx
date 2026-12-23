import { type ComponentChildren, hydrate, render } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { AppContext, useApp } from '../lib/app-context';
import { whenIdle } from '../lib/idle';

let hydrating = false;
const waiting = new Set<() => void>();

// 引き継ぎは途中で止まらずに終わるため、その間だけ印を立てればよい。
export const markHydration = (run: () => void) => {
  hydrating = true;
  run();
  hydrating = false;
};

// HTMLを作ったときと違うデータで引き継ぐと表示が崩れるので、データを変える前に、残りをすべて引き継ぐ。
export const finishHydration = () => {
  for (const start of waiting) start();
};

type Props = { as?: 'div' | 'section'; class?: string; children: ComponentChildren };

// サーバーが作ったHTMLの引き継ぎを後回しにする範囲。まとめて引き継ぐと、その間の操作に応えられない。
// 手が空いたときに1つずつ引き継ぎ、その前に触れられたら、その場で引き継ぐ。
export const Deferred = ({ as: Tag = 'div', class: className, children }: Props) => {
  const app = useApp();
  const container = useRef<HTMLElement>(null);
  const [later] = useState(hydrating);
  const content = <AppContext.Provider value={app}>{children}</AppContext.Provider>;
  // HTMLと同じ内容。引き継ぐ前に親が描き直されても、まずこれで引き継ぐ。
  const first = useRef(content);
  const latest = useRef(content);
  const started = useRef(false);
  latest.current = content;

  const start = () => {
    const node = container.current;
    if (started.current || !node) return;
    started.current = true;
    waiting.delete(start);
    markHydration(() => hydrate(first.current, node));
    if (latest.current !== first.current) render(latest.current, node);
  };

  // 別の木として描いているので、親の描き直しを自分で伝える。
  useLayoutEffect(() => {
    const node = container.current;
    if (later && started.current && node && latest.current !== first.current) render(latest.current, node);
  });
  // 描画の後 (useEffect) に予約すると、親を引き継いだ直後のfinishHydrationから漏れる。
  useLayoutEffect(() => {
    const node = container.current;
    if (!later || !node) return;
    waiting.add(start);
    const cancel = whenIdle(start);
    return () => {
      cancel();
      waiting.delete(start);
      if (started.current) render(null, node);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 表示された時点で1回だけ予約する
  }, []);

  if (!later) return <Tag class={className}>{children}</Tag>;
  // 引き継ぎの間は、dangerouslySetInnerHTMLの中身とHTMLが違っても、HTMLがそのまま残る。
  return (
    <Tag
      ref={container as never}
      class={className}
      dangerouslySetInnerHTML={{ __html: '' }}
      onPointerOver={start}
      onPointerDown={start}
      onFocusIn={start}
    />
  );
};
