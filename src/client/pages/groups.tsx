import { Text } from '../ui/label';
import { formatCount } from '@/shared/format';
import type { GroupsView } from '@/shared/types';
import { useHref, useTitle } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { groupPath, targetPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { useFlip } from '../lib/use-flip';
import { usePage, useSearchState } from '../lib/use-search-state';
import { Faces } from '../ui/faces';
import { Icon } from '../ui/icon';
import { Empty, Load } from '../ui/load';
import { Pager } from '../ui/pager';
import { SearchBox } from '../ui/search';
import { type Option, Segmented } from '../ui/tabs';

type Sort = 'new' | 'size' | 'mine';

const sorts: Option<Sort>[] = [
  { value: 'new', label: '新しい', icon: 'clock' },
  { value: 'size', label: '大きい', icon: 'users' },
  { value: 'mine', label: '入っている', icon: 'joined' },
];

const Card = ({ row: { group, count, members } }: { row: GroupsView['rows'][number] }) => (
  <a class="panel group-card" href={useHref()(groupPath(group.name))}>
    <strong>{group.name}</strong>
    <Faces users={members} size={32} />
    <span class="group-count">
      <Icon name="user" size={16} />
      <Text>{formatCount(count)}</Text>
    </span>
  </a>
);

const GroupsPage = () => {
  const href = useHref();
  const page = usePage(48);
  const { search, update } = useSearchState();
  const sort = sorts.find(({ value }) => value === search.get('sort'))?.value ?? 'new';
  const query = useQuery('groups', { sort, limit: page.limit, offset: page.offset });
  const root = useFlip<HTMLDivElement>(query.data);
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
      <div ref={root}>
        <Load
          query={query}
          skeleton={
            <ul class="group-cards">
              {Array.from({ length: page.limit }, (_, index) => (
                <li key={index} class="panel group-card" />
              ))}
            </ul>
          }
        >
          {({ rows, size }) =>
            rows.length === 0 ? (
              <Empty />
            ) : (
              <>
                <ul class="group-cards">
                  {rows.map((row) => (
                    <li key={row.group.id} data-key={row.group.id}>
                      <Card row={row} />
                    </li>
                  ))}
                </ul>
                <Pager size={size} {...page} />
              </>
            )
          }
        </Load>
      </div>
    </>
  );
};

export default GroupsPage;
