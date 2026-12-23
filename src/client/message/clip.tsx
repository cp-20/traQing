import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

// 枠に入りきらない分を隠す。続きがあるときだけ、下の端をぼかす。
export const Clip = ({ children }: { children: ComponentChildren }) => {
  const content = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState(false);
  useEffect(() => {
    const element = content.current;
    if (!element) return;
    // 画像や文字の折り返しで高さが変わるため、変わるたびに確かめる。
    const observer = new ResizeObserver(() => setClipped(element.scrollHeight > element.clientHeight + 1));
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={content} class="clip" data-clipped={clipped || undefined}>
      {children}
    </div>
  );
};
