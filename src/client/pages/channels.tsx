import { hasPrevious } from '@/shared/period';
import { filterParams } from '@/shared/queries';
import { useApp, useHref, useTitle } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { targetPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { usePage, useSearchState } from '../lib/use-search-state';
import { ChannelMapView, Crumbs } from '../ui/channel-map';
import { PagedRanking } from '../ui/paged-ranking';
import { SearchBox } from '../ui/search';
import { useSort } from '../ui/sort';
import { type Option, Segmented } from '../ui/tabs';

type Kind = 'posts' | 'stamps' | 'subscribers';

const options: Option<Kind>[] = [
  { value: 'posts', label: '投稿', icon: 'message' },
  { value: 'stamps', label: 'スタンプ', icon: 'smile' },
  { value: 'subscribers', label: '通知している人', short: '通知', icon: 'bell' },
];

const ChannelsPage = () => {
  const { filter } = useApp();
  const href = useHref();
  const { search, update } = useSearchState();
  const page = usePage(50);
  const value = options.find((option) => option.value === search.get('by'))?.value ?? 'posts';
  const kind = value === 'posts' ? 'channel' : value === 'stamps' ? 'stampChannel' : 'subscribers';
  const compared = kind !== 'subscribers' && hasPrevious(filter.period);
  const { sort, control } = useSort(['count', 'rise'], compared);
  const under = search.get('in') ?? undefined;
  const paging = { limit: page.limit, offset: page.offset, under };
  const map = useQuery('channelMap', page.offset === 0 ? { ...filterParams(filter), kind, under } : null);
  const ranking = useQuery(
    'ranking',
    kind === 'subscribers' ? null : { ...filterParams(filter), ...paging, kind, sort, line: true },
  );
  const people = useQuery('people', kind === 'subscribers' ? null : { ...filterParams(filter), ...paging, kind, sort });
  const current = useQuery('current', kind === 'subscribers' ? { ...paging, kind } : null);
  useTitle('チャンネル');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">チャンネル</h1>
        <Segmented
          label="数えるもの"
          value={value}
          options={options}
          onChange={(by) => update({ by: by === 'posts' ? undefined : by, sort: undefined, page: undefined })}
        />
        <SearchBox type="channel" onSelect={(hit) => void navigate(href(targetPath(hit) ?? '/channels'))} />
      </header>
      {page.offset === 0 && <ChannelMapView query={map} under={under} compared={compared} />}
      <section class="panel" aria-label="順位">
        {(control || (under && page.offset > 0)) && (
          <header class="panel-header">
            {/* 2ページ目からは地図がないので、どの階層の順位かをここに出す。 */}
            {under && page.offset > 0 && <Crumbs path={under} />}
            {control}
          </header>
        )}
        <PagedRanking
          query={kind === 'subscribers' ? current : ranking}
          bare
          compare={kind !== 'subscribers'}
          rising={sort === 'rise'}
          people={kind === 'subscribers' ? undefined : people}
          {...page}
        />
      </section>
    </>
  );
};

export default ChannelsPage;
