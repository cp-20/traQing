import { formatCount } from '@/shared/format';
import type { Placed, Ranking } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { targetName, targetPath } from '../lib/paths';
import type { Query } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { usePointed } from '../lib/use-pointed';
import { Avatar } from './image';
import { Empty, Load } from './load';
import { Change } from './ranking';
import { Tip, WhilePointed } from './tip';

export const placeStyle = ({ wide, narrow }: Placed) => ({
  '--wx': `${wide[0]}%`,
  '--wy': `${wide[1]}%`,
  '--ww': `${wide[2]}%`,
  '--wh': `${wide[3]}%`,
  '--nx': `${narrow[0]}%`,
  '--ny': `${narrow[1]}%`,
  '--nw': `${narrow[2]}%`,
  '--nh': `${narrow[3]}%`,
});

// パネルの内側の最大の幅。画像の大きさを選ぶのに使う。
const fullWidth = 1290;

const Faces = ({ ranking }: { ranking: Ranking }) => {
  const href = useHref();
  const { pointed, listeners } = usePointed();
  return (
    <div class="crowd-faces" {...listeners}>
      {ranking.rows.map(({ target, count }, index) => {
        const spot = ranking.places?.[index];
        const path = targetPath(target);
        if (!spot || target.type !== 'user') return null;
        const Tag = path ? 'a' : 'span';
        return (
          <Tag
            key={target.id}
            class="face"
            data-key={target.id}
            data-at={index}
            href={path && href(path)}
            aria-label={`${targetName(target)} ${formatCount(count)}`}
            style={placeStyle(spot)}
          >
            <Avatar user={target.ref} size={Math.round((spot.wide[2] / 100) * fullWidth)} />
          </Tag>
        );
      })}
      <WhilePointed by={pointed}>
        {(at) => {
          const active = ranking.rows[at];
          const place = ranking.places?.[at]?.wide;
          return (
            active &&
            place && (
              <Tip x={(place[0] + place[2] / 2) / 100} top={`${place[1]}%`}>
                <span>{targetName(active.target)}</span>
                <strong>{formatCount(active.count)}</strong>
                <Change count={active.count} previous={active.previous} />
              </Tip>
            )
          );
        }}
      </WhilePointed>
    </div>
  );
};

// 件数を顔の大きさで表す。誰が賑わせているかを、数字を読まずに見渡せるようにする。
export const Crowd = ({ query }: { query: Query<Ranking> }) => {
  const root = useFlip<HTMLDivElement>(query.data);
  return (
    <div ref={root}>
      <Load query={query} skeleton={<div class="crowd-faces" />}>
        {(ranking) => (ranking.rows.length === 0 ? <Empty /> : <Faces ranking={ranking} />)}
      </Load>
    </div>
  );
};
