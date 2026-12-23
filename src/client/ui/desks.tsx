import type { CSSProperties } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import type { Desk, DesksView } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { groupPath } from '../lib/paths';
import type { Query } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { type Pointed, usePointed } from '../lib/use-pointed';
import { Avatar } from './image';
import { Text } from './label';
import { Empty, Load } from './load';
import { Pager } from './pager';
import { Tip, WhilePointed } from './tip';

// 席は上から時計回りに並べる。円卓の中心からの距離 (px) で返す。
const seatAt = (index: number, count: number, ring: number) => {
  const angle = (index / count) * 2 * Math.PI - Math.PI / 2;
  return [ring * Math.cos(angle), ring * Math.sin(angle)].map((value) => value.toFixed(1));
};

// 幅ごとの値を、CSS (lists.css) が図の幅で選べるように並べて渡す。
const byWidth = (name: string, values: number[]) =>
  Object.fromEntries(values.map((value, index) => [`--${name}${index}`, value])) as CSSProperties;

type DeskProps = { desk: Desk; at: number; pointed: Pointed; times: Map<string, number> };

const Table = ({ desk, at, pointed, times }: DeskProps) => {
  const href = useHref();
  const { name, count, members, label, font, ring, radius, crowd, hall, places } = desk;
  const seats = members.map((_, index) => seatAt(index, members.length, ring));
  return (
    <li
      class="desk"
      data-key={name}
      data-hall={hall || undefined}
      style={{
        '--radius': radius,
        '--ring': ring,
        '--font': font,
        ...byWidth(
          'x',
          places.map(([x]) => x),
        ),
        ...byWidth(
          'y',
          places.map(([, y]) => y),
        ),
      }}
    >
      {crowd.length > 0 && (
        <svg class="desk-crowd" viewBox={`${-radius} ${-radius} ${radius * 2} ${radius * 2}`} aria-hidden="true">
          {crowd.map(([distance, dots]) => (
            <circle key={distance} r={distance} pathLength={dots * 100} />
          ))}
        </svg>
      )}
      <a href={href(groupPath(name))} aria-label={`@${name} ${formatCount(count)}人`}>
        <span class="desk-top" aria-hidden="true">
          {label.map((line, index) => (
            <strong key={index}>{line}</strong>
          ))}
          <Text>{formatCount(count)}人</Text>
        </span>
        {members.map((user, index) => (
          <span
            key={user.id}
            class="seat"
            data-at={at + index}
            data-of={user.id}
            style={{ '--x': seats[index]?.[0], '--y': seats[index]?.[1] }}
          >
            <Avatar user={user} size={28} />
          </span>
        ))}
      </a>
      <WhilePointed by={pointed}>
        {(index) => {
          const user = members[index - at];
          const [x = '0', y = '0'] = seats[index - at] ?? [];
          const joined = user && times.get(user.id);
          return (
            user && (
              <Tip x={0.5} left={`calc(50% + var(--unit) * ${x})`} top={`calc(50% + var(--unit) * ${Number(y) - 14})`}>
                <span>
                  {user.displayName} <small>@{user.name}</small>
                </span>
                {joined !== undefined && joined > 1 && <span>ここに出ている{joined}つに参加</span>}
              </Tip>
            )
          );
        }}
      </WhilePointed>
    </li>
  );
};

// 指している人が座っている、ほかの席までの線。席の場所は図の幅で変わるので、描かれた場所から求める。
const Threads = ({ by }: { by: Pointed }) => {
  const [paths, setPaths] = useState<string[]>([]);
  useEffect(() => {
    const draw = () => {
      const root = by.root;
      const base = root?.getBoundingClientRect();
      if (!root || !base) return;
      const centers = [...root.querySelectorAll('[data-linked]')].map((seat) => {
        const { left, top, width, height } = seat.getBoundingClientRect();
        return { on: seat.matches('[data-pointed]'), x: left + width / 2 - base.left, y: top + height / 2 - base.top };
      });
      const from = centers.find(({ on }) => on);
      setPaths(
        from
          ? centers.flatMap(({ on, x, y }) => {
              if (on) return [];
              // まっすぐだと、間の円卓の名前や顔に重なったときに読み取れないので、少したわませる。
              const [dx, dy] = [x - from.x, y - from.y];
              const middle = { x: from.x + dx / 2 - dy * 0.12, y: from.y + dy / 2 + dx * 0.12 };
              // 顔の上には重ねず、縁で止める。
              const edge = (seat: { x: number; y: number }) => {
                const away = Math.hypot(middle.x - seat.x, middle.y - seat.y) || 1;
                return [seat.x + ((middle.x - seat.x) / away) * 17, seat.y + ((middle.y - seat.y) / away) * 17];
              };
              return `M${edge(from)}Q${[middle.x, middle.y]} ${edge({ x, y })}`;
            })
          : [],
      );
    };
    by.listeners.add(draw);
    return () => {
      by.listeners.delete(draw);
    };
  }, [by]);
  return (
    paths.length > 0 && (
      <svg class="desk-threads" aria-hidden="true">
        {paths.map((path) => (
          <path key={path} d={path} />
        ))}
      </svg>
    )
  );
};

const Room = ({ view: { desks, heights } }: { view: DesksView }) => {
  const { pointed, listeners } = usePointed<HTMLUListElement>();
  const times = useMemo(() => {
    const found = new Map<string, number>();
    for (const { members } of desks) for (const { id } of members) found.set(id, (found.get(id) ?? 0) + 1);
    return found;
  }, [desks]);
  let at = 0;
  return (
    <ul class="desks" style={byWidth('h', heights)} {...listeners}>
      <Threads by={pointed} />
      {desks.map((desk) => {
        const first = at;
        at += desk.members.length;
        return <Table key={desk.name} desk={desk} at={first} pointed={pointed} times={times} />;
      })}
    </ul>
  );
};

type Props = {
  query: Query<DesksView>;
  limit: number;
  offset: number;
  onMove: (offset: number) => void;
};

// グループを円卓で表す。真ん中に名前を書き、周りにメンバーが座る。席に座りきらない人は、その外側の点で1人ずつ表す。
// 全員が別のグループにも入っているグループは、そのグループと同じ会場に置く。
// 顔を指すと、同じ人がほかのどのグループにいるかを、線でつなぐ。
export const Desks = ({ query, limit, offset, onMove }: Props) => {
  const root = useFlip<HTMLElement>(query.data);
  return (
    <section ref={root} class="panel" aria-label="グループ">
      <Load query={query} skeleton={<div class="desks bone" />}>
        {(view) =>
          view.desks.length === 0 ? (
            <Empty />
          ) : (
            <>
              <div class="desks-frame">
                <Room view={view} />
              </div>
              <Pager size={view.size} limit={limit} offset={offset} onMove={onMove} />
            </>
          )
        }
      </Load>
    </section>
  );
};
