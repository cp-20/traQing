import { Text } from '../ui/label';
import { formatCount } from '@/shared/format';
import type { Ranking } from '@/shared/types';
import { useHref, useTitle } from '../lib/app-context';
import { tagPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { useSearchState } from '../lib/use-search-state';
import { Icon } from '../ui/icon';
import { Empty, Load } from '../ui/load';
import { Members, MembersSkeleton } from '../ui/members';
import { SearchBox } from '../ui/search';

// 多い順に並べると、大きい文字が先頭に固まる。名前から決まる順に混ぜて、散らばらせる。
const scatter = (name: string) => [...name].reduce((hash, letter) => (hash * 31 + letter.charCodeAt(0)) % 9973, 7);

const Cloud = ({ ranking, selected }: { ranking: Ranking; selected?: string }) => {
  const href = useHref();
  const rows = [...ranking.rows].sort((a, b) => scatter(a.target.id) - scatter(b.target.id));
  const least = Math.min(...rows.map(({ count }) => count));
  const range = Math.max(1, ranking.max - least);
  return (
    <ul class="tag-cloud">
      {rows.map(({ target: { id }, count }) => (
        <li key={id}>
          <a
            href={href(tagPath(id))}
            aria-current={id === selected || undefined}
            style={{ '--size': Math.sqrt((count - least) / range).toFixed(3) }}
          >
            {id}
            <small>{formatCount(count)}</small>
          </a>
        </li>
      ))}
    </ul>
  );
};

const TagsPage = () => {
  const { search, update } = useSearchState();
  const selected = search.get('tag') ?? undefined;
  const query = useQuery('current', { kind: 'tags', limit: 100 });
  const users = useQuery('tagged', selected === undefined ? null : { name: selected });
  // 一覧にないタグや、一覧も届いていないときは、人数が分からない。
  const size = query.data?.rows.find(({ target }) => target.id === selected)?.count ?? 1;
  useTitle(selected ?? 'タグ');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">タグ</h1>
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
      <section class="panel" aria-label="多くの人についているタグ">
        <Load query={query} skeleton={<div class="tag-cloud bone" />}>
          {(ranking) => (ranking.rows.length === 0 ? <Empty /> : <Cloud ranking={ranking} selected={selected} />)}
        </Load>
      </section>
    </>
  );
};

export default TagsPage;
