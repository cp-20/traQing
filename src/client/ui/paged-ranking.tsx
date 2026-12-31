import type { ComponentChildren } from 'preact';
import type { PeopleView, Ranking } from '@/shared/types';
import type { Query } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { Empty, Load } from './load';
import { Pager } from './pager';
import { Row, RowsSkeleton } from './ranking';

type Props = {
  query: Query<Ranking>;
  // 1ページの件数と、先頭の位置。
  limit: number;
  offset: number;
  onMove: (offset: number) => void;
  people?: Query<PeopleView>;
  bare?: boolean;
  extra?: (row: Ranking['rows'][number]) => ComponentChildren;
};

export const PagedRanking = ({ query, limit, offset, onMove, people, bare, extra }: Props) => {
  const root = useFlip<HTMLDivElement>(query.data);
  return (
    <div ref={root}>
      <Load query={query} skeleton={<RowsSkeleton count={limit} bare={bare} />}>
        {(ranking) => (
          <>
            {ranking.rows.length === 0 ? (
              <Empty />
            ) : (
              <ol class="rows rows-wide">
                {ranking.rows.map((row) => (
                  <Row
                    key={row.target.id}
                    row={row}
                    value={ranking.rising ? row.count - (row.previous ?? 0) : row.count}
                    max={ranking.max}
                    people={people}
                  >
                    {extra?.(row)}
                  </Row>
                ))}
              </ol>
            )}
            <Pager size={ranking.size} limit={limit} offset={offset} onMove={onMove} />
          </>
        )}
      </Load>
    </div>
  );
};
