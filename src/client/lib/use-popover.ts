import { useLayoutEffect, useRef, useState } from 'preact/hooks';

// 外側を押すかEscで閉じる小窓。閉じたら、開いたボタンにフォーカスを戻す。
export const usePopover = <T extends HTMLElement>() => {
  const [open, setOpen] = useState(false);
  const root = useRef<T>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      root.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);
  return { open, setOpen, root };
};
