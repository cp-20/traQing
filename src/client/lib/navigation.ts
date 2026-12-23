// 画面の移動。Appが描画されたときに実体を渡す。
type Handlers = {
  navigate: (href: string, options: { replace?: boolean; keepScroll?: boolean }) => Promise<void>;
  prefetch: (href: string) => void;
};

let handlers: Handlers | undefined;

export const connectNavigation = (next: Handlers) => {
  handlers = next;
};

export const navigate = async (href: string, options: { replace?: boolean; keepScroll?: boolean } = {}) =>
  handlers?.navigate(href, options);

const internalLink = (event: Event) => {
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link?.href || link.target || link.hasAttribute('download') || link.origin !== location.origin) return undefined;
  // 「#」だけのリンクと、画面ではないものはブラウザに任せる。
  if (link.hash && link.pathname === location.pathname) return undefined;
  return /^\/(api|assets)\//.test(link.pathname) ? undefined : link.href;
};

// リンクは普通のaのまま置く。左クリックだけを横取りし、別のタブで開く操作などはブラウザに任せる。
export const interceptLinks = () => {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const href = internalLink(event);
    if (!href) return;
    event.preventDefault();
    const keepScroll = event.target instanceof Element && event.target.closest('a[data-keep-scroll]') !== null;
    void navigate(href, { keepScroll });
  });
  let timer: ReturnType<typeof setTimeout>;
  let moved = '';
  const placeOf = ({ clientX, clientY }: PointerEvent) => `${clientX},${clientY}`;
  document.addEventListener('pointermove', (event) => (moved = placeOf(event)), { passive: true });
  document.addEventListener('pointerover', (event) => {
    clearTimeout(timer);
    // 画面が変わり、止まっているポインターの下にたまたま来ただけのリンクは先読みしない。
    if (placeOf(event) === moved) return;
    const href = internalLink(event);
    // 通り過ぎただけのリンクも先読みしない。
    if (href) timer = setTimeout(() => handlers?.prefetch(href), 60);
  });
  for (const type of ['pointerdown', 'focusin']) {
    document.addEventListener(type, (event) => {
      const href = internalLink(event);
      if (href) handlers?.prefetch(href);
    });
  }
};
