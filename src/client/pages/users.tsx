import type { CrowdKind } from '@/shared/types';
import { useHref, useTitle } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { targetPath } from '../lib/paths';
import { useSearchState } from '../lib/use-search-state';
import { Explorer } from '../ui/explorer';
import { SearchBox } from '../ui/search';
import { CrowdSky, SectionPlace } from '../ui/sky';
import { type Option, Segmented } from '../ui/tabs';

const choices: [Option<string> & { kind: CrowdKind }, ...(Option<string> & { kind: CrowdKind })[]] = [
  { value: 'posts', label: '投稿', icon: 'message', kind: 'poster' },
  { value: 'given', label: 'つけたスタンプ', short: 'つけた', icon: 'given', kind: 'giver' },
  { value: 'received', label: 'もらったスタンプ', short: 'もらった', icon: 'received', kind: 'receiver' },
  { value: 'groups', label: 'グループ', icon: 'group', kind: 'groups' },
  { value: 'tags', label: 'タグ', icon: 'tag', kind: 'taggedUsers' },
];

const UsersPage = () => {
  const href = useHref();
  const { search, update } = useSearchState();
  const { value, kind } = choices.find((choice) => choice.value === search.get('by')) ?? choices[0];
  useTitle('ユーザー');
  return (
    <>
      <header id="page-header" class="toolbar">
        <h1 class="sr-only">ユーザー</h1>
        <Segmented
          label="数えるもの"
          value={value}
          options={choices}
          onChange={(by) => update({ by: by === 'posts' ? undefined : by, sort: undefined, page: undefined })}
        />
        <SearchBox type="user" onSelect={(hit) => void navigate(href(targetPath(hit) ?? '/users'))} />
      </header>
      <Explorer kind={kind} figure={<CrowdSky kind={kind} />} place={(path) => <SectionPlace path={path} />} />
    </>
  );
};

export default UsersPage;
