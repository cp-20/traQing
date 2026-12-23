import { useLayoutEffect, useRef, useState } from 'preact/hooks';

type Keys = {
  // キーボードで入ったときに、最初に指すもの。
  start: number;
  length: number;
  // 矢印キーで進む数。
  across: number;
  down: number;
};

class Pointer {
  at: number | undefined;
  root: HTMLElement | null = null;
  // 値を出す部品。指しているものが変わったときに描き直すのは、ここだけにする。
  listeners = new Set<(at: number | undefined) => void>();

  point(at: number | undefined) {
    if (at === this.at) return;
    this.at = at;
    this.mark();
    for (const listener of this.listeners) listener(at);
  }

  // 指しているものに印を付ける。見た目はこの印に付け、:hoverは使わない。隙間を通ったときにちらつくため。
  // 同じもの (data-ofが同じ要素) がほかの場所にもあれば、それにも別の印を付ける。
  mark() {
    const next = this.at === undefined ? null : this.root?.querySelector<HTMLElement>(`[data-at="${this.at}"]`);
    const of = next?.dataset.of;
    const same = of ? [...(this.root?.querySelectorAll(`[data-of="${CSS.escape(of)}"]`) ?? [])] : [];
    this.put('data-pointed', next ? [next] : []);
    this.put('data-linked', same.length > 1 ? same : []);
    this.root?.toggleAttribute('data-linking', same.length > 1);
  }

  private put(name: string, items: Element[]) {
    for (const item of this.root?.querySelectorAll(`[${name}]`) ?? []) {
      if (!items.includes(item)) item.removeAttribute(name);
    }
    for (const item of items) item.setAttribute(name, '');
  }
}

export type Pointed = Pick<Pointer, 'at' | 'listeners'>;

// 図の中で、いま指しているもの (data-atに番号を書いた要素) を求める。
// 図を離れるまで、直前に指したものを保つ。図には数百個のマスがあるので、動かすたびに図まで描き直さない。
export const usePointed = <T extends HTMLElement = HTMLDivElement>(keys?: Keys) => {
  const root = useRef<T>(null);
  const [pointed] = useState(() => new Pointer());
  const pick = ({ target }: Event) => {
    const item = target instanceof Element && target.closest<HTMLElement>('[data-at]');
    if (item) pointed.point(Number(item.dataset.at));
    // 中に押せるものがない図は、図そのものにキーボードで入る。押したときは、指しているものを変えない。
    else if (keys && target === root.current && root.current?.matches(':focus-visible')) pointed.point(keys.start);
  };
  const clear = () => pointed.point(undefined);
  const onKeyDown = (event: KeyboardEvent) => {
    if (!keys) return;
    const { start, length, across, down } = keys;
    if (event.key === 'Escape') return clear();
    const step = { ArrowLeft: -across, ArrowRight: across, ArrowUp: -down, ArrowDown: down }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    pointed.point(((pointed.at ?? start) + step + length) % length);
  };
  // 中身が変わると、同じ番号が別の要素に移る。
  useLayoutEffect(() => {
    pointed.root = root.current;
    pointed.mark();
  });
  // 指で触れたときは、離しても読めるように残し、ほかの場所に触れたら消す。
  useLayoutEffect(() => {
    const onPointerDown = ({ target }: Event) => root.current?.contains(target as Node) || pointed.point(undefined);
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [pointed]);
  return {
    pointed: pointed as Pointed,
    listeners: {
      ref: root,
      tabIndex: keys && 0,
      onPointerOver: pick,
      onPointerLeave: (event: PointerEvent) => event.pointerType === 'mouse' && clear(),
      onFocusIn: pick,
      onFocusOut: clear,
      onKeyDown: keys && onKeyDown,
    },
  };
};
