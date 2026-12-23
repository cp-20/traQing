import { useHref, useTitle } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { targetPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { usePage, useSearchState } from '../lib/use-search-state';
import { Desks } from '../ui/desks';
import { SearchBox } from '../ui/search';
import { type Option, Segmented } from '../ui/tabs';

type Sort = 'new' | 'size' | 'mine';

const sorts: Option<Sort>[] = [
  { value: 'new', label: '新しい', icon: 'clock' },
  { value: 'size', label: '大きい', icon: 'users' },
  { value: 'mine', label: '入っている', icon: 'joined' },
];

const GroupsPage = () => {
  const href = useHref();
  const { search, update } = useSearchState();
  const sort = sorts.find(({ value }) => value === search.get('sort'))?.value ?? 'new';
  // 人の多いグループの円卓は大きいので、数を減らす。
  const page = usePage(sort === 'size' ? 24 : 48);
  const query = useQuery('groups', { sort, limit: page.limit, offset: page.offset });
  useTitle('グループ');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">グループ</h1>
        <Segmented
          label="並び順"
          value={sort}
          options={sorts}
          onChange={(next) => update({ sort: next === 'new' ? undefined : next, page: undefined })}
        />
        <SearchBox type="group" onSelect={(hit) => void navigate(href(targetPath(hit) ?? '/groups'))} />
      </header>
      <Desks query={query} {...page} />
    </>
  );
};

export default GroupsPage;
