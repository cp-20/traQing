import { useLayoutEffect, useRef } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import { filterParams } from '@/shared/queries';
import { civil, dayOf, formatShortDay } from '@/shared/time';
import type { BirthsView } from '@/shared/types';
import { useApp, useHref } from '../lib/app-context';
import { easeOut, isStill } from '../lib/motion';
import { stampPath, userPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { usePointed } from '../lib/use-pointed';
import { FigureHeader, FigureName } from './figure';
import { Avatar, Stamp } from './image';
import { Text } from './label';
import { Empty, Load } from './load';
import { Tip, WhilePointed } from './tip';

// 図の幅の上限。画像の大きさを選ぶのに使う。
const fullWidth = 1290;
// 図の寸法 (px)。サーバーの配置の計算 (balloons.ts) と揃える。handは、紐を持つ高さ。
export const shapes = { wide: { width: 1088, height: 480, hand: 416 }, narrow: { height: 440, hand: 376 } };

const Strings = ({ births, shape }: { births: BirthsView; shape: 'wide' | 'narrow' }) => {
  const { height, hand } = shapes[shape];
  const width = shape === 'wide' ? shapes.wide.width : births.width;
  const from = (hand / height) * 100;
  const svg = useRef<SVGSVGElement>(null);
  const drawn = useRef(births);
  // 風船が新しい場所に着くころに、紐を出す。
  useLayoutEffect(() => {
    if (drawn.current === births) return;
    drawn.current = births;
    if (!isStill())
      svg.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, {}], { duration: 500, easing: easeOut });
  }, [births]);
  return (
    <svg
      ref={svg}
      class="balloon-strings"
      data-shape={shape}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {births.stamps.map(({ stamp, holder, [shape]: [x, y, size] }) => {
        const hold = births.holders[holder]?.[shape] ?? x;
        const to = y + ((size / 2) * width) / height;
        const middle = (from + to) / 2;
        const at = (...point: number[]) => point.map((value) => value.toFixed(2)).join(' ');
        return <path key={stamp.id} d={`M${at(hold, from)}C${at(hold, middle)} ${at(x, middle)} ${at(x, to)}`} />;
      })}
    </svg>
  );
};

const sinceLabel = (since: number, thisYear: number) => {
  const { year, month } = civil(dayOf(since));
  return year === thisYear ? formatShortDay(dayOf(since)) : `${year}/${month}`;
};

const Sky = ({ births }: { births: BirthsView }) => {
  const href = useHref();
  const { syncedAt } = useApp();
  const { year } = civil(dayOf(syncedAt));
  const { pointed, listeners } = usePointed();
  const root = useFlip<HTMLDivElement>(births);
  const { holders, stamps, ticks } = births;
  return (
    <div ref={root} class="trend-scroll">
      <div class="balloons" style={{ '--width': births.width }} {...listeners}>
        {ticks.map(({ value, wide, narrow }) => (
          <i key={value} class="sky-tick" style={{ '--wy': wide, '--ny': narrow }}>
            {formatCount(value)}
          </i>
        ))}
        <Strings births={births} shape="wide" />
        <Strings births={births} shape="narrow" />
        {holders.map(({ user, since, rest, wide, narrow }) => (
          <a
            key={`${since} ${user.id}`}
            class="balloon-holder"
            data-key={`${since} ${user.id}`}
            href={href(userPath(user.name))}
            title={`${user.displayName} (@${user.name})`}
            style={{ '--wx': wide, '--nx': narrow }}
          >
            <Avatar user={user} size={24} />
            <Text>{sinceLabel(since, year)}</Text>
            {rest > 0 && <small>+{formatCount(rest)}</small>}
          </a>
        ))}
        {stamps.map(({ stamp, count, wide, narrow }, index) => (
          <a
            key={stamp.id}
            class="balloon"
            data-at={index}
            data-key={stamp.id}
            href={href(stampPath(stamp.name))}
            aria-label={`:${stamp.name}: ${formatCount(count)}件`}
            style={{
              '--wx': wide[0],
              '--wy': wide[1],
              '--ws': wide[2],
              '--nx': narrow[0],
              '--ny': narrow[1],
              '--ns': narrow[2],
            }}
          >
            <Stamp stamp={stamp} size={Math.round((wide[2] * fullWidth) / 100)} />
          </a>
        ))}
        <WhilePointed by={pointed}>
          {(at) => {
            const item = stamps[at];
            const [x, y, size] = item?.wide ?? [0, 0, 0];
            const by = item && holders[item.holder]?.user;
            return (
              item && (
                <Tip x={x / 100} top={`calc(${y}% - ${size / 2}cqi)`}>
                  <span>:{item.stamp.name}:</span>
                  <strong>{formatCount(item.count)}</strong>
                  {by && <span>@{by.name}が作成</span>}
                </Tip>
              )
            );
          }}
        </WhilePointed>
      </div>
    </div>
  );
};

// 期間の間に生まれたスタンプを、作った人が持つ風船にする。よく使われているものほど高く上がる。
export const StampBirths = () => {
  const { filter } = useApp();
  const query = useQuery('births', filterParams(filter));
  return (
    <div class="panel">
      <FigureHeader place={<FigureName icon="smile" name="新しいスタンプ" />} value={query.data} unit="個" />
      <Load query={query} skeleton={<div class="balloons bone" />}>
        {(births) => (births.count === 0 ? <Empty /> : <Sky births={births} />)}
      </Load>
    </div>
  );
};
