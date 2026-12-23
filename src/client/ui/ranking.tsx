import { Text } from './label';
import type { ComponentChildren } from 'preact';
import { formatChange, formatCount } from '@/shared/format';
import { hasPrevious } from '@/shared/period';
import type { Params } from '@/shared/queries';
import type { Compared, People, PeopleView, RankingRow, Target } from '@/shared/types';
import { useApp, useHref } from '../lib/app-context';
import { targetName, targetPath } from '../lib/paths';
import { type Query, useQuery } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { Faces } from './faces';
import { Icon } from './icon';
import { Avatar, Stamp } from './image';
import { Empty, Load } from './load';
import { ShortenedPath } from './path';
import { Sparkline } from './sparkline';

export const Change = ({ count, previous }: { count: number; previous: number | null }) => {
  if (previous === null) return null;
  const { direction, text } = formatChange(count, previous);
  return (
    <span class="change" data-direction={direction} title={`${formatCount(previous)} → ${formatCount(count)}`}>
      <Text>{text}</Text>
      {direction !== 'flat' && <Icon name={direction === 'up' ? 'up' : 'decline'} size={14} />}
    </span>
  );
};

// 件数の下の段に置く増減。件数が届く前も、届いたときと同じ高さを空けておく。
export const ChangeRow = ({ value }: { value?: Compared }) => {
  const compared = hasPrevious(useApp().filter.period);
  return value ? <Change {...value} /> : compared ? <span class="change" /> : null;
};

// 3位までは、金・銀・銅の王冠に数字を入れる。
export const Rank = ({ value }: { value: number }) =>
  value > 3 ? (
    <span class="rank text">{value}</span>
  ) : (
    <span class="rank" data-medal={value}>
      <Icon name="crown" size={28} />
      <Text>{value}</Text>
    </span>
  );

// 1つの数に添える順位。
export const Standing = ({ value }: { value: number }) =>
  value > 3 ? (
    <>
      <Icon name="trophy" size={16} />
      <Text>{formatCount(value)}位</Text>
    </>
  ) : (
    <>
      <Rank value={value} />
      <span class="sr-only">位</span>
    </>
  );

type LabelProps = {
  target: Target;
  // ほかの種類と並ぶとき。チャンネルにも#の印を付け、名前の左端を揃える。
  mixed?: boolean;
};

const TargetImage = ({ target, mixed }: LabelProps) => {
  if (target.type === 'user') return <Avatar user={target.ref} size={28} />;
  if (target.type === 'stamp') return <Stamp stamp={target.ref} size={28} />;
  // チャンネルの名前は#から始まるので、印を重ねない。
  if (target.type === 'channel' && !mixed) return null;
  return (
    <span class="target-icon">
      <Icon name={target.type === 'channel' ? 'hash' : target.type === 'group' ? 'group' : 'tag'} />
    </span>
  );
};

const TargetText = ({ target, mixed }: LabelProps) => {
  if (target.type === 'user' && target.ref) {
    return (
      <>
        <bdi class="text-clip">{target.ref.displayName}</bdi>
        <small class="text-clip">@{target.ref.name}</small>
      </>
    );
  }
  if (target.type === 'channel' && target.ref) {
    return mixed ? (
      <bdi class="text-clip">
        <ShortenedPath {...target.ref} under="" />
      </bdi>
    ) : (
      <ShortenedPath {...target.ref} />
    );
  }
  return (
    <bdi class="lone-name text-clip">
      {target.type === 'stamp' && target.ref ? target.ref.name : targetName(target)}
    </bdi>
  );
};

export const TargetLabel = ({ children, ...label }: LabelProps & { children?: ComponentChildren }) => (
  <span class="target">
    <TargetImage {...label} />
    <span class="target-text">
      <TargetText {...label} />
      {children}
    </span>
  </span>
);

// 順位より後に届くことがあるので、届く前から場所を空けておく。
const RowPeople = ({ people }: { people: People | undefined }) => (
  <span class="row-people">{people && <Faces users={people.users} size={20} total={people.size} />}</span>
);

type RowProps = {
  row: RankingRow;
  max: number;
  compare?: boolean;
  // 増えた件数で並べているとき。棒の長さも増えた件数で決める。
  rising?: boolean;
  // チャンネルごとの、よく話している人。並べるときだけ渡す。
  people?: Query<PeopleView>;
  children?: ComponentChildren;
};

export const Row = ({ row, max, compare: wanted = true, rising, people, children }: RowProps) => {
  // 全期間のように比べる相手がないときは、増減の列を空けたままにしない。
  const compare = wanted && row.previous !== null;
  const href = useHref();
  const path = targetPath(row.target);
  const content = (
    <>
      <Rank value={row.rank} />
      <TargetLabel target={row.target}>{people && <RowPeople people={people.data?.[row.target.id]} />}</TargetLabel>
      {row.line && <Sparkline line={row.line} />}
      <span class="count text">{formatCount(row.count)}</span>
      {compare && <Change count={row.count} previous={row.previous} />}
    </>
  );
  return (
    <li
      class="row"
      data-key={row.target.id}
      data-line={row.line && ''}
      data-compare={compare ? '' : undefined}
      data-people={people && ''}
      style={{ '--share': max ? (row.count - (rising ? (row.previous ?? 0) : 0)) / max : 0 }}
    >
      {path ? <a href={href(path)}>{content}</a> : <div>{content}</div>}
      {children}
    </li>
  );
};

// bareは、名前の左に絵がないチャンネルの行。
export const RowsSkeleton = ({ count, bare }: { count: number; bare?: boolean }) => (
  <ol class="rows" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => (
      <li key={index} class="row">
        <div>
          <span class="rank">{index + 1}</span>
          <span class="target">
            {!bare && <span class="target-icon bone" />}
            <span class="bone" style={{ width: `${70 - ((index * 13) % 35)}%`, height: 14 }} />
          </span>
          <span class="bone count" style={{ width: 40, height: 14 }} />
        </div>
      </li>
    ))}
  </ol>
);

type Props = {
  params: Params<'ranking'>;
  // 並ぶ数の見込み。グループの人数のように、上限より少ないと分かっているときに渡す。
  expected?: number;
};

// 1人の記録に絞っているときは、いつも同じ人になるので出さない。
const peopleParams = ({ period, bots, kind, stamp, user, giver, receiver, limit }: Params<'ranking'>) =>
  (kind === 'channel' || kind === 'stampChannel') && !user && !giver && !receiver
    ? { period, bots, kind, stamp, limit }
    : null;

// 上位だけの一覧。件数が足りないときも高さを保ち、期間を変えても下の内容が動かないようにする。
export const TopRanking = ({ params, expected = Infinity }: Props) => {
  const limit = Math.min(params.limit ?? 10, expected);
  const query = useQuery('ranking', params);
  const wanted = peopleParams(params);
  const people = useQuery('people', wanted);
  const root = useFlip<HTMLDivElement>(query.data);
  return (
    <div ref={root} class="top-ranking" style={{ '--rows': limit }}>
      <Load
        query={query}
        skeleton={<RowsSkeleton count={limit} bare={params.kind === 'channel' || params.kind === 'stampChannel'} />}
      >
        {(ranking) =>
          ranking.rows.length === 0 ? (
            <Empty />
          ) : (
            <ol class="rows">
              {ranking.rows.map((row) => (
                <Row key={row.target.id} row={row} max={ranking.max} people={wanted ? people : undefined} />
              ))}
            </ol>
          )
        }
      </Load>
    </div>
  );
};
