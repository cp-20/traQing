import { formatCount } from '@/shared/format';
import type { Gathering, GatheringsView } from '@/shared/types';
import type { Query } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { Faces } from './faces';
import { Text } from './label';
import { Empty, Load } from './load';
import { Pager } from './pager';

type Props = {
  query: Query<GatheringsView>;
  limit: number;
  offset: number;
  onMove: (offset: number) => void;
  nameOf?: (name: string) => string;
  hrefOf: (row: Gathering) => string;
  // いま中身を開いているもの。
  selected?: string;
};

// グループやタグのような人の集まりを、名前と顔で並べる。
export const Cards = ({ query, limit, offset, onMove, nameOf = (name) => name, hrefOf, selected }: Props) => {
  const root = useFlip<HTMLDivElement>(query.data);
  return (
    <div ref={root}>
      <Load
        query={query}
        skeleton={
          <ul class="cards">
            {Array.from({ length: limit }, (_, index) => (
              <li key={index} class="panel card" />
            ))}
          </ul>
        }
      >
        {({ rows, size }) =>
          rows.length === 0 ? (
            <Empty />
          ) : (
            <>
              <ul class="cards">
                {rows.map((row) => (
                  <li key={row.name} data-key={row.name}>
                    <a
                      class="panel card"
                      href={hrefOf(row)}
                      title={nameOf(row.name)}
                      aria-current={row.name === selected || undefined}
                    >
                      <strong class="text-clip">{nameOf(row.name)}</strong>
                      {row.similar ? (
                        <span class="card-more">
                          <Text>ほか{formatCount(row.similar)}種類</Text>
                        </span>
                      ) : (
                        <Faces users={row.members} size={24} total={row.count} />
                      )}
                    </a>
                  </li>
                ))}
              </ul>
              <Pager size={size} limit={limit} offset={offset} onMove={onMove} />
            </>
          )
        }
      </Load>
    </div>
  );
};
