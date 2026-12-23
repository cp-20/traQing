import { Text } from './label';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import type { Pointed } from '../lib/use-pointed';
import { Icon } from './icon';

type Props = {
  // 図の中での位置。xは0〜1で、右端に近いほど左へ寄せて、図からはみ出さないようにする。
  x: number;
  left?: string;
  top: string;
  children: ComponentChildren;
};

// 指しているものの上に出す、名前と件数。
export const Tip = ({ x, left = `${x * 100}%`, top, children }: Props) => (
  <div class="tip" role="status" style={{ '--x': x, left, top }}>
    {children}
  </div>
);

// 指しているものがある間だけ、中身を描く。
export const WhilePointed = ({ by, children }: { by: Pointed; children: (at: number) => ComponentChildren }) => {
  const [at, setAt] = useState(by.at);
  useLayoutEffect(() => {
    by.listeners.add(setAt);
    return () => {
      by.listeners.delete(setAt);
    };
  }, [by]);
  return at === undefined ? null : <>{children(at)}</>;
};

// 図の中で最も多いところ。指しているものとは別の場所に、いつも出しておく。
export const Peak = ({ name, count }: { name: string; count: number }) => (
  <p class="peak">
    {count > 0 && (
      <>
        <Icon name="crown" size={16} />
        <Text>最多 {name}</Text>
        <strong class="text">{formatCount(count)}</strong>
      </>
    )}
  </p>
);
