import { useLayoutEffect, useRef } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import { easeOut, isStill } from '../lib/motion';

// 1文字分。数が変わったときだけ、前の数字を上下に送り出して新しい数字を入れる。
// 止まっている間は普通の文字にしておく。ずらして見せたままにすると、1段の高さに端数が出て、数字ごとに上下の位置が揃わない。
const Digit = ({ character, rising }: { character: string; rising: boolean }) => {
  const root = useRef<HTMLSpanElement>(null);
  const last = useRef(character);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element || last.current === character) return;
    const side = rising ? 'above' : 'below';
    const old = last.current;
    last.current = character;
    if (isStill()) return;
    for (const animation of element.getAnimations()) animation.cancel();
    const settle = () => {
      delete element.dataset.above;
      delete element.dataset.below;
    };
    settle();
    element.dataset[side] = old;
    const animation = element.animate([{ transform: `translateY(${rising ? '' : '-'}100%)` }, { transform: 'none' }], {
      duration: 450,
      easing: easeOut,
    });
    animation.onfinish = settle;
  }, [character, rising]);
  return (
    <span class="digit">
      <span ref={root}>{character}</span>
    </span>
  );
};

// 見出しの数。値が変わると、変わった桁だけが回る。
export const RollingCount = ({ value }: { value: number }) => {
  const last = useRef(value);
  const rising = value >= last.current;
  useLayoutEffect(() => {
    last.current = value;
  }, [value]);
  const characters = [...formatCount(value)];
  return (
    <span class="rolling">
      <span class="sr-only">{formatCount(value)}</span>
      <span class="digits" aria-hidden="true">
        {characters.map((character, index) => (
          // 桁が増えても同じ位の数字が続けて回るよう、右から数える。
          <Digit key={characters.length - index} character={character} rising={rising} />
        ))}
      </span>
    </span>
  );
};
