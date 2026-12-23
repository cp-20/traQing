import { useMemo } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import { filterParams } from '@/shared/queries';
import type { CrowdKind, CrowdSection, CrowdView } from '@/shared/types';
import { useApp, useHref } from '../lib/app-context';
import { groupPath, userPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { usePointed } from '../lib/use-pointed';
import { useSearchState } from '../lib/use-search-state';
import { Crumbs, FigureHeader, useZoomLink } from './figure';
import { Avatar } from './image';
import { Text } from './label';
import { Empty, Load } from './load';
import { Change } from './ranking';
import { Tip, WhilePointed } from './tip';

// 図を描く幅の上限。顔の画像の大きさを選ぶのに使う。
const fullWidth = 1290;

type Person = CrowdSection['people'][number];

const Face = ({ person, at }: { person: Person; at: number }) => {
  const href = useHref();
  const { user, wide, narrow } = person;
  return (
    <a
      class="sky-face"
      data-at={at}
      data-key={user.id}
      href={href(userPath(user.name))}
      aria-label={`${user.displayName} (@${user.name}) ${formatCount(person.count)}件`}
      style={{
        '--wx': wide[0],
        '--wy': wide[1],
        '--ws': wide[2],
        '--wc': wide[3],
        '--nx': narrow[0],
        '--ny': narrow[1],
        '--ns': narrow[2],
        '--nc': narrow[3],
      }}
    >
      <Avatar user={user} size={Math.round((wide[2] * fullWidth) / 100)} />
      <b aria-hidden="true">@{user.name}</b>
    </a>
  );
};

const Column = ({ section, alone }: { section: CrowdSection; alone: boolean }) => {
  const zoom = useZoomLink();
  const { name, others, rest, wide, narrow } = section;
  const style = { '--wx': wide[0], '--ws': wide[1], '--nx': narrow[0], '--ns': narrow[1] };
  const inside = (
    <>
      <span class="sky-others">
        {others.map((user) => (
          <Avatar key={user.id} user={user} size={16} />
        ))}
        {rest > 0 && <Text>+{formatCount(rest)}</Text>}
      </span>
      {!alone && (
        <>
          <strong>{name ?? 'ほかの学年'}</strong>
          <span class="sky-count">{formatCount(section.count)}</span>
          <Change count={section.count} previous={section.previous} />
        </>
      )}
    </>
  );
  // まとめた列は、1つの学年に絞れない。
  if (alone || name === null)
    return (
      <div class="sky-column" data-alone={alone || undefined} style={style}>
        {inside}
      </div>
    );
  return (
    <a class="sky-column" style={style} {...zoom(name)}>
      {inside}
    </a>
  );
};

const Sky = ({ crowd }: { crowd: CrowdView }) => {
  const { pointed, listeners } = usePointed();
  const root = useFlip<HTMLDivElement>(crowd);
  const people = useMemo(() => crowd.sections.flatMap((section) => section.people), [crowd]);
  const alone = crowd.path !== null;
  return (
    <div ref={root} class="sky-scroll">
      <div class="sky" style={{ '--width': crowd.width }} {...listeners}>
        {crowd.ticks.map(({ value, wide, narrow }) => (
          <i key={value} class="sky-tick" style={{ '--wy': wide, '--ny': narrow }}>
            {formatCount(value)}
          </i>
        ))}
        {crowd.sections.map((section) => (
          <Column key={section.name ?? ''} section={section} alone={alone} />
        ))}
        {people.map((person, index) => (
          <Face key={person.user.id} person={person} at={index} />
        ))}
        <WhilePointed by={pointed}>
          {(at) => {
            const person = people[at];
            const [x, y, size] = person?.wide ?? [0, 0, 0];
            return (
              person && (
                <Tip x={x / 100} top={`calc(${y}% - ${size / 2}cqi)`}>
                  <span>
                    {person.user.displayName} <small>@{person.user.name}</small>
                  </span>
                  <strong>{formatCount(person.count)}</strong>
                  <Change count={person.count} previous={person.previous} />
                </Tip>
              )
            );
          }}
        </WhilePointed>
      </div>
    </div>
  );
};

// 見ている学年。
export const SectionPlace = ({ path }: { path: string | null | undefined }) => (
  <Crumbs
    icon="users"
    whole="すべてのユーザー"
    path={path}
    pageOf={(name) => (name.startsWith('@') ? groupPath(name.slice(1)) : undefined)}
  />
);

// 学年を横に、件数を高さにして、1人ずつの顔を浮かべる。高いほど多く、10倍ごとに同じだけ上がる。
export const CrowdSky = ({ kind }: { kind: CrowdKind }) => {
  const { filter } = useApp();
  const under = useSearchState().search.get('in') ?? undefined;
  const query = useQuery('crowd', { ...filterParams(filter), kind, under });
  const { data } = query;
  return (
    <div class="panel">
      <FigureHeader place={<SectionPlace path={data ? data.path : under} />} value={data} />
      <Load
        query={query}
        skeleton={
          <div class="sky-scroll">
            <div class="sky bone" />
          </div>
        }
      >
        {(crowd) => (crowd.sections.length === 0 ? <Empty /> : <Sky crowd={crowd} />)}
      </Load>
    </div>
  );
};
