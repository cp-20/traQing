import { isRankingKind, targetTypes } from '@/shared/kinds';
import { hasPrevious } from '@/shared/period';
import { filterParams } from '@/shared/queries';
import type { MapKind } from '@/shared/types';
import { useApp } from '../lib/app-context';
import { useQuery } from '../lib/query';
import { usePage, useSearchState } from '../lib/use-search-state';
import { AreaMap, Crumbs } from './area-map';
import { PagedRanking } from './paged-ranking';
import { useSort } from './sort';

// 全体を見渡す地図と、順位の表。地図で選んだ階層は、両方に効く。
export const Explorer = ({ kind }: { kind: MapKind }) => {
  const { filter } = useApp();
  const { search } = useSearchState();
  const page = usePage(50);
  const type = targetTypes[kind];
  const period = filterParams(filter);
  const compared = isRankingKind(kind) && hasPrevious(filter.period);
  const { sort, control } = useSort(compared);
  const under = search.get('in') ?? undefined;
  const paging = { limit: page.limit, offset: page.offset, under };
  const first = page.offset === 0;
  const map = useQuery('map', first ? { ...period, kind, under } : null);
  const ranking = useQuery('ranking', isRankingKind(kind) ? { ...period, ...paging, kind, sort, line: true } : null);
  const current = useQuery('current', isRankingKind(kind) ? null : { ...paging, kind });
  const wanted = kind === 'channel' || kind === 'stampChannel' || kind === 'stamp';
  const people = useQuery('people', wanted ? { ...period, ...paging, kind, sort } : null);
  return (
    <>
      {first && <AreaMap type={type} query={map} under={under} compared={compared} />}
      <section class="panel" aria-label="順位">
        {(control || (under && !first)) && (
          <header class="panel-header">
            {/* 2ページ目からは地図がないので、どの階層の順位かをここに出す。 */}
            {under && !first && <Crumbs type={type} path={under} />}
            {control}
          </header>
        )}
        <PagedRanking
          query={isRankingKind(kind) ? ranking : current}
          bare={type === 'channel'}
          compare={isRankingKind(kind)}
          rising={sort === 'rise'}
          people={wanted ? people : undefined}
          {...page}
        />
      </section>
    </>
  );
};
