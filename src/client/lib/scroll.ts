// 履歴の1件ごとに、読んでいた位置を覚える。
const positions = new Map<string, number>();
let current = '';

const idOf = (state: unknown) => (state as { id?: string } | null)?.id ?? '';

export const newEntry = (implied: string) => ({ implied, id: `${performance.timeOrigin}-${performance.now()}` });

// 期間の書かれていないURLが、その画面を開いたときに表していた条件。
export const impliedOf = (state: unknown) => (state as { implied?: string } | null)?.implied;

export const positionOf = (state: unknown) => positions.get(idOf(state)) ?? 0;

// 画面を入れ替えた直後に呼ぶ。これより後のスクロールを、新しい画面の位置として覚える。
export const enterEntry = (top: number | undefined) => {
  current = idOf(history.state);
  if (top !== undefined) window.scrollTo({ top });
};

export const trackScroll = () => {
  enterEntry(undefined);
  document.addEventListener('scroll', () => positions.set(current, window.scrollY), { passive: true });
  history.scrollRestoration = 'manual';
  // 再読み込みでは、ブラウザに位置を戻してもらう。
  window.addEventListener('pagehide', () => {
    history.scrollRestoration = 'auto';
  });
  window.addEventListener('pageshow', () => {
    history.scrollRestoration = 'manual';
  });
};
