import { formatCount } from '@/shared/format';
import { filterParams } from '@/shared/queries';
import type { Ranking } from '@/shared/types';
import { useApp, useHref, useTitle } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { stampPath, targetName, targetPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { usePage, useSearchState } from '../lib/use-search-state';
import { StampBirths } from '../ui/balloons';
import { Explorer } from '../ui/explorer';
import { Stamp } from '../ui/image';
import { Load } from '../ui/load';
import { Pager } from '../ui/pager';
import { SearchBox } from '../ui/search';
import { StampTrend } from '../ui/trend';
import { type Option, Segmented } from '../ui/tabs';

type View = 'used' | 'new';

const views: Option<View>[] = [
  { value: 'used', label: '使われた数', icon: 'smile' },
  { value: 'new', label: '新しい', icon: 'clock' },
];

const Wall = ({ ranking }: { ranking: Ranking }) => {
  const href = useHref();
  return (
    <ol class="stamp-wall">
      {ranking.rows.map(
        ({ target, count }) =>
          target.type === 'stamp' &&
          target.ref && (
            <li key={target.id} data-key={target.id}>
              <a href={href(stampPath(target.ref.name))} title={targetName(target)}>
                <Stamp stamp={target.ref} size={56} />
                <span class="text-clip">{targetName(target)}</span>
                <small>{formatCount(count)}</small>
              </a>
            </li>
          ),
      )}
    </ol>
  );
};

// まだ使われていないものもあるので、順位ではなく絵を並べる。
const Newest = () => {
  const { filter } = useApp();
  const page = usePage(60);
  const query = useQuery('ranking', {
    ...filterParams(filter),
    limit: page.limit,
    offset: page.offset,
    kind: 'stamp',
    sort: 'new',
  });
  const root = useFlip<HTMLElement>(query.data);
  const figure = page.offset === 0 && <StampBirths />;
  // 1つもないことは、図のほうで伝える。
  if (query.data?.size === 0) return figure;
  return (
    <>
      {figure}
      <section ref={root} class="panel" aria-label="新しい順">
        <Load
          query={query}
          skeleton={
            <ol class="stamp-wall">
              {Array.from({ length: page.limit }, (_, index) => (
                <li key={index} class="stamp-blank" />
              ))}
            </ol>
          }
        >
          {(ranking) => (
            <>
              <Wall ranking={ranking} />
              <Pager size={ranking.size} {...page} />
            </>
          )}
        </Load>
      </section>
    </>
  );
};

const StampsPage = () => {
  const href = useHref();
  const { search, update } = useSearchState();
  const view = views.find(({ value }) => value === search.get('by'))?.value ?? 'used';
  useTitle('スタンプ');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">スタンプ</h1>
        <Segmented
          label="並べ方"
          value={view}
          options={views}
          onChange={(by) => update({ by: by === 'used' ? undefined : by, sort: undefined, page: undefined })}
        />
        <SearchBox type="stamp" onSelect={(hit) => void navigate(href(targetPath(hit) ?? '/stamps'))} />
      </header>
      {view === 'used' ? <Explorer kind="stamp" figure={<StampTrend />} /> : <Newest />}
    </>
  );
};

export default StampsPage;
