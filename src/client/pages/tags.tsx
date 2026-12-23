import { tagPattern } from '@/shared/kinds';
import { useTitle } from '../lib/app-context';
import { useQuery } from '../lib/query';
import { usePage, useSearchState } from '../lib/use-search-state';
import { Cards } from '../ui/cards';
import { Icon } from '../ui/icon';
import { Text } from '../ui/label';
import { Empty, Load } from '../ui/load';
import { Members, MembersSkeleton } from '../ui/members';
import { SearchBox } from '../ui/search';
import { type Option, Segmented } from '../ui/tabs';

type Sort = 'size' | 'mine';

const sorts: Option<Sort>[] = [
  { value: 'size', label: '多い', icon: 'users' },
  { value: 'mine', label: '自分についている', short: '自分', icon: 'user' },
];

const TagsPage = () => {
  const { search, link, update } = useSearchState();
  const page = usePage(60);
  const sort = sorts.find(({ value }) => value === search.get('sort'))?.value ?? 'size';
  const like = search.get('like') ?? undefined;
  const selected = search.get('tag') ?? undefined;
  const query = useQuery('tags', { sort, like, limit: page.limit, offset: page.offset });
  const users = useQuery('tagged', selected === undefined ? null : { name: selected });
  // 一覧にないタグや、一覧も届いていないときは、人数が分からない。
  const size = query.data?.rows.find(({ name }) => name === selected)?.count ?? 1;
  useTitle(selected ?? 'タグ');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">タグ</h1>
        <Segmented
          label="並び順"
          value={sort}
          options={sorts}
          onChange={(next) =>
            update({ sort: next === 'size' ? undefined : next, like: undefined, tag: undefined, page: undefined })
          }
        />
        <SearchBox type="tag" onSelect={(hit) => update({ tag: hit.id })} />
      </header>
      {selected !== undefined && (
        <section class="panel" aria-label={selected}>
          <header class="panel-header">
            <h2 class="heading">
              <Icon name="tag" />
              <Text>{selected}</Text>
            </h2>
            <button type="button" class="icon-button" aria-label="閉じる" onClick={() => update({ tag: undefined })}>
              <Icon name="close" />
            </button>
          </header>
          <Load query={users} skeleton={<MembersSkeleton count={size} />}>
            {(members) => (members.length === 0 ? <Empty /> : <Members members={members} />)}
          </Load>
        </section>
      )}
      {like !== undefined && (
        <nav class="crumbs" aria-label="絞り込み">
          <a class="button" href={link({ like: undefined, tag: undefined, page: undefined })}>
            <Icon name="tag" />
            <Text>すべてのタグ</Text>
          </a>
          <span class="button" aria-current="true">
            <Text>{like.replaceAll('0', '…')}</Text>
          </span>
        </nav>
      )}
      <Cards
        query={query}
        {...page}
        selected={selected}
        hrefOf={({ name, similar }) =>
          similar ? link({ like: tagPattern(name), tag: undefined, page: undefined }) : link({ tag: name })
        }
      />
    </>
  );
};

export default TagsPage;
