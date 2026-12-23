import type { MapKind } from '@/shared/types';
import { useHref, useTitle } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { targetPath } from '../lib/paths';
import { useSearchState } from '../lib/use-search-state';
import { AreaMap, ChannelPlace } from '../ui/area-map';
import { Explorer } from '../ui/explorer';
import { SearchBox } from '../ui/search';
import { type Option, Segmented } from '../ui/tabs';

const choices: [Option<string> & { kind: MapKind }, ...(Option<string> & { kind: MapKind })[]] = [
  { value: 'posts', label: '投稿', icon: 'message', kind: 'channel' },
  { value: 'stamps', label: 'スタンプ', icon: 'smile', kind: 'stampChannel' },
  { value: 'subscribers', label: '通知している人', short: '通知', icon: 'bell', kind: 'subscribers' },
];

const ChannelsPage = () => {
  const href = useHref();
  const { search, update } = useSearchState();
  const { value, kind } = choices.find((choice) => choice.value === search.get('by')) ?? choices[0];
  useTitle('チャンネル');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">チャンネル</h1>
        <Segmented
          label="数えるもの"
          value={value}
          options={choices}
          onChange={(by) => update({ by: by === 'posts' ? undefined : by, sort: undefined, page: undefined })}
        />
        <SearchBox type="channel" onSelect={(hit) => void navigate(href(targetPath(hit) ?? '/channels'))} />
      </header>
      <Explorer kind={kind} figure={<AreaMap kind={kind} />} place={(path) => <ChannelPlace path={path} />} />
    </>
  );
};

export default ChannelsPage;
