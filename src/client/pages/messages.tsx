import { filterParams } from '@/shared/queries';
import type { SearchHit } from '@/shared/types';
import { useApp, useTitle } from '../lib/app-context';
import { useQuery } from '../lib/query';
import { usePage, useSearchState } from '../lib/use-search-state';
import { Icon } from '../ui/icon';
import { Avatar } from '../ui/image';
import { Pager } from '../ui/pager';
import { Posts } from '../ui/posts';
import { SearchBox } from '../ui/search';
import { StampFilter } from '../ui/stamp-filter';

const nameOf = (hit: SearchHit) => (hit.type === 'channel' ? hit.ref.path : hit.ref.name);

const MessagesPage = () => {
  const { filter } = useApp();
  const { search, update } = useSearchState();
  const page = usePage(12);
  const people = {
    receiver: search.get('receiver') ?? undefined,
    channel: search.get('channel') ?? undefined,
  };
  const name = search.get('stamp') ?? undefined;
  const params = filterParams(filter);
  const query = useQuery('posts', { ...params, ...people, stamp: name, limit: page.limit, offset: page.offset });
  const stamp = useQuery('stamp', name === undefined ? null : { name }).data?.stamp;
  const stamps = useQuery('ranking', { ...params, ...people, kind: 'stamp', limit: 12 });
  useTitle('投稿');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">スタンプの多い投稿</h1>
        {(['receiver', 'channel'] as const).map((key) =>
          people[key] === undefined ? (
            <SearchBox
              key={key}
              type={key === 'receiver' ? 'user' : 'channel'}
              onSelect={(hit) => update({ [key]: nameOf(hit), page: undefined })}
            />
          ) : (
            <button
              key={key}
              type="button"
              class="scope"
              aria-label={`${people[key]}の絞り込みを解除`}
              onClick={() => update({ [key]: undefined, page: undefined })}
            >
              {key === 'receiver' ? <Avatar user={{ name: people[key] }} size={24} /> : <Icon name="hash" size={16} />}
              <span class="text-clip">{people[key]}</span>
              <Icon name="close" size={16} />
            </button>
          ),
        )}
      </header>
      <StampFilter
        stamps={stamps.data?.rows}
        count={12}
        selected={name === undefined ? undefined : (stamp ?? { id: '', name })}
        onSelect={(next) => update({ stamp: next?.name, page: undefined })}
      />
      <Posts query={query} count={page.limit} stamp={stamp} />
      {query.data && <Pager size={query.data.size} {...page} />}
    </>
  );
};

export default MessagesPage;
