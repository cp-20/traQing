import { formatCount } from '@/shared/format';
import { hasPrevious } from '@/shared/period';
import { filterParams } from '@/shared/queries';
import type { Ranking } from '@/shared/types';
import { useApp, useHref, useTitle } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { targetName, targetPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { usePage } from '../lib/use-search-state';
import { Stamp } from '../ui/image';
import { Empty, Load } from '../ui/load';
import { Pager } from '../ui/pager';
import { Change } from '../ui/ranking';
import { SearchBox } from '../ui/search';
import { useSort } from '../ui/sort';

// 1ページ目の上位は大きく見せる。順位で大きさを決めるので、届く前から場所が決まる。
const sizeOf = (index: number, first: boolean) => (!first ? 48 : index < 4 ? 144 : index < 12 ? 72 : 48);

const Wall = ({ ranking, first }: { ranking: Ranking; first: boolean }) => {
  const href = useHref();
  return (
    <ol class="stamp-wall">
      {ranking.rows.map((row, index) => {
        const { target, count, previous } = row;
        const size = sizeOf(index, first);
        const path = targetPath(target);
        const content = (
          <>
            <Stamp stamp={target.type === 'stamp' ? target.ref : null} size={size} />
            <strong>{formatCount(count)}</strong>
            <Change count={count} previous={previous} />
          </>
        );
        return (
          <li key={target.id} data-key={target.id} data-size={size} title={targetName(target)}>
            {path ? <a href={href(path)}>{content}</a> : <span>{content}</span>}
          </li>
        );
      })}
    </ol>
  );
};

const StampsPage = () => {
  const { filter } = useApp();
  const href = useHref();
  const page = usePage(96);
  const { sort, control } = useSort(['count', 'rise', 'new'], hasPrevious(filter.period));
  const first = page.offset === 0 && sort !== 'new';
  const query = useQuery('ranking', {
    ...filterParams(filter),
    limit: page.limit,
    offset: page.offset,
    kind: 'stamp',
    sort,
  });
  const root = useFlip<HTMLElement>(query.data);
  useTitle('スタンプ');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">スタンプ</h1>
        {control}
        <SearchBox type="stamp" onSelect={(hit) => void navigate(href(targetPath(hit) ?? '/stamps'))} />
      </header>
      <section ref={root} class="panel" aria-label="使われたスタンプ">
        <Load
          query={query}
          skeleton={
            <ol class="stamp-wall">
              {Array.from({ length: page.limit }, (_, index) => (
                <li key={index} data-size={sizeOf(index, first)} class="stamp-blank" />
              ))}
            </ol>
          }
        >
          {(ranking) => (ranking.rows.length === 0 ? <Empty /> : <Wall ranking={ranking} first={first} />)}
        </Load>
        {query.data && <Pager size={query.data.size} {...page} />}
      </section>
    </>
  );
};

export default StampsPage;
