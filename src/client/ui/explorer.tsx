import type { ComponentChildren } from 'preact';
import { isRankingKind, targetTypes } from '@/shared/kinds';
import { hasPrevious } from '@/shared/period';
import { filterParams } from '@/shared/queries';
import type { CrowdKind, MapKind } from '@/shared/types';
import { useApp } from '../lib/app-context';
import { useQuery } from '../lib/query';
import { usePage, useSearchState } from '../lib/use-search-state';
import { PagedRanking } from './paged-ranking';
import { useSort } from './sort';

type Props = {
  kind: MapKind | CrowdKind | 'stamp';
  // 全体を見渡す図。1ページ目にだけ出す。
  figure: ComponentChildren;
  // 図で選んだ範囲までの道のり。
  place?: (path: string) => ComponentChildren;
};

// 全体を見渡す図と、順位の表。図で選んだ範囲は、両方に効く。
export const Explorer = ({ kind, figure, place }: Props) => {
  const { filter } = useApp();
  const { search } = useSearchState();
  const page = usePage(50);
  const period = filterParams(filter);
  const { sort, control } = useSort(isRankingKind(kind) && hasPrevious(filter.period));
  const under = search.get('in') ?? undefined;
  const paging = { limit: page.limit, offset: page.offset, under };
  const first = page.offset === 0;
  const ranking = useQuery('ranking', isRankingKind(kind) ? { ...period, ...paging, kind, sort, line: true } : null);
  const current = useQuery('current', isRankingKind(kind) ? null : { ...paging, kind });
  const wanted = kind === 'channel' || kind === 'stampChannel' || kind === 'stamp';
  const people = useQuery('people', wanted ? { ...period, ...paging, kind, sort } : null);
  // 2ページ目からは図がないので、どの範囲の順位かをここに出す。
  const crumbs = under && !first && place?.(under);
  return (
    <>
      {first && figure}
      <section class="panel" aria-label="順位">
        {(control || crumbs) && (
          <header class="panel-header">
            {crumbs}
            {control}
          </header>
        )}
        <PagedRanking
          query={isRankingKind(kind) ? ranking : current}
          bare={targetTypes[kind] === 'channel'}
          people={wanted ? people : undefined}
          {...page}
        />
      </section>
    </>
  );
};
