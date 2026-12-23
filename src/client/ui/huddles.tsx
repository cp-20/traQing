import { Fragment } from 'preact';
import { useMemo } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import type { Gathering, GatheringsView } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { huddle } from '../lib/huddle';
import { groupPath } from '../lib/paths';
import type { Query } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { type Pointed, usePointed } from '../lib/use-pointed';
import { Avatar } from './image';
import { Text } from './label';
import { Empty, Load } from './load';
import { Pager } from './pager';
import { Tip, WhilePointed } from './tip';

// 顔の直径に対する、輪の縁までの余白。
const margin = 0.4;
// 顔の直径 (px)。広い画面と狭い画面で変える。
const faces = { wide: 30, narrow: 25 };
// 輪の下の名前と、次の段までの間隔 (px)。
const below = 64;
// 縦の位置の刻み (px)。CSS (lists.css) と揃える。
const step = 8;
const percent = (value: number) => Math.round(value * 10000) / 100;

// 続きもののグループは名前の終わりだけが違うので、区切りのところで折り返して、終わりまで見せる。
const breakable = (name: string) =>
  name.split(/(?<=[-_])/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));

// 2列分の幅に入る輪の大きさ。これより大きい輪は3列分を使う。
const narrowest = 3.7;
const rowsOf = (across: number, face: number) => Math.ceil((across * face + below) / step);

type HuddleProps = { group: Gathering; at: number; pointed: Pointed; seen: Map<string, number> };

const Huddle = ({ group, at, pointed, seen }: HuddleProps) => {
  const href = useHref();
  const { members, count } = group;
  const more = count - members.length;
  const { size, spots } = huddle(members.length + (more > 0 ? 1 : 0));
  const across = size + margin;
  const place = (index: number) => {
    const [x, y] = spots[index] ?? [0, 0];
    return { x: 0.5 + x / across, y: 0.5 + y / across };
  };
  const style = (index: number) => {
    const { x, y } = place(index);
    return { left: `${percent(x)}%`, top: `${percent(y)}%` };
  };
  return (
    <li
      data-key={group.name}
      style={{
        '--across': Math.round(across * 100) / 100,
        '--span': across > narrowest ? 3 : 2,
        '--wide-rows': rowsOf(across, faces.wide),
        '--narrow-rows': rowsOf(across, faces.narrow),
      }}
    >
      <a href={href(groupPath(group.name))} aria-label={`@${group.name} ${formatCount(count)}人`}>
        <span class="huddle">
          {members.map((user, index) => (
            <span key={user.id} data-at={at + index} data-of={user.id} style={style(index)}>
              <Avatar user={user} size={30} />
            </span>
          ))}
          {more > 0 && (
            <span class="face-more" style={style(members.length)}>
              <Text>+{formatCount(more)}</Text>
            </span>
          )}
        </span>
        <strong>{breakable(`@${group.name}`)}</strong>
      </a>
      <WhilePointed by={pointed}>
        {(index) => {
          const user = members[index - at];
          const { x, y } = place(index - at);
          const groups = user && seen.get(user.id);
          return (
            user && (
              <Tip
                x={x}
                left={`calc(50% + var(--face) * ${((x - 0.5) * across).toFixed(3)})`}
                top={`calc(var(--face) * ${(y * across - 0.5).toFixed(3)})`}
              >
                <span>
                  {user.displayName} <small>@{user.name}</small>
                </span>
                {groups !== undefined && groups > 1 && <span>ここに出ている{groups}つに参加</span>}
              </Tip>
            )
          );
        }}
      </WhilePointed>
    </li>
  );
};

const List = ({ rows }: { rows: Gathering[] }) => {
  const { pointed, listeners } = usePointed<HTMLUListElement>();
  const seen = useMemo(() => {
    const times = new Map<string, number>();
    for (const { members } of rows) for (const { id } of members) times.set(id, (times.get(id) ?? 0) + 1);
    return times;
  }, [rows]);
  let at = 0;
  return (
    <ul
      class="huddles"
      style={{ '--wide-face': `${faces.wide}px`, '--narrow-face': `${faces.narrow}px` }}
      {...listeners}
    >
      {rows.map((group) => {
        const first = at;
        at += group.members.length;
        return <Huddle key={group.name} group={group} at={first} pointed={pointed} seen={seen} />;
      })}
    </ul>
  );
};

type Props = {
  query: Query<GatheringsView>;
  limit: number;
  offset: number;
  onMove: (offset: number) => void;
};

// グループを、メンバーの顔で組んだ輪で並べる。人が多いほど大きい。
// 顔を指すと、同じ人がほかのどのグループにいるかが浮かび上がる。
export const Huddles = ({ query, limit, offset, onMove }: Props) => {
  const root = useFlip<HTMLElement>(query.data);
  return (
    <section ref={root} class="panel" aria-label="グループ">
      <Load query={query} skeleton={<div class="huddles bone" />}>
        {({ rows, size }) =>
          rows.length === 0 ? (
            <Empty />
          ) : (
            <>
              <List rows={rows} />
              <Pager size={size} limit={limit} offset={offset} onMove={onMove} />
            </>
          )
        }
      </Load>
    </section>
  );
};
