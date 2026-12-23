import { hasPrevious } from '@/shared/period';
import { filterParams } from '@/shared/queries';
import type { CurrentKind, RankingKind } from '@/shared/types';
import { useApp, useHref, useTitle } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { targetPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { usePage, useSearchState } from '../lib/use-search-state';
import { Crowd } from '../ui/crowd';
import { PagedRanking } from '../ui/paged-ranking';
import { SearchBox } from '../ui/search';
import { useSort } from '../ui/sort';
import { type Option, Segmented } from '../ui/tabs';

type Choice = Option<string> & { ranking?: RankingKind; current?: CurrentKind };

const choices: Choice[] = [
  { value: 'posts', label: '投稿', icon: 'message', ranking: 'poster' },
  { value: 'given', label: 'つけたスタンプ', short: 'つけた', icon: 'given', ranking: 'giver' },
  { value: 'received', label: 'もらったスタンプ', short: 'もらった', icon: 'received', ranking: 'receiver' },
  { value: 'groups', label: 'グループ', icon: 'group', current: 'groups' },
  { value: 'tags', label: 'タグ', icon: 'tag', current: 'taggedUsers' },
];

const UsersPage = () => {
  const { filter } = useApp();
  const href = useHref();
  const { search, update } = useSearchState();
  const page = usePage(50);
  const choice = choices.find(({ value }) => value === search.get('by')) ?? (choices[0] as Choice);
  const { sort, control } = useSort(['count', 'rise'], choice.ranking !== undefined && hasPrevious(filter.period));
  const first = page.offset === 0;
  const paging = { limit: page.limit, offset: page.offset, places: first };
  const ranking = useQuery(
    'ranking',
    choice.ranking ? { ...filterParams(filter), ...paging, kind: choice.ranking, sort, line: true } : null,
  );
  const current = useQuery('current', choice.current ? { ...paging, kind: choice.current } : null);
  const query = choice.current ? current : ranking;
  useTitle('ユーザー');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">ユーザー</h1>
        <Segmented
          label="数えるもの"
          value={choice.value}
          options={choices}
          onChange={(by) => update({ by: by === 'posts' ? undefined : by, sort: undefined, page: undefined })}
        />
        {control}
        <SearchBox type="user" onSelect={(hit) => void navigate(href(targetPath(hit) ?? '/users'))} />
      </header>
      {first && (
        <section class="panel" aria-label="上位50人">
          <Crowd query={query} />
        </section>
      )}
      <section class="panel" aria-label="順位">
        <PagedRanking query={query} compare={!choice.current} rising={sort === 'rise'} {...page} />
      </section>
    </>
  );
};

export default UsersPage;
