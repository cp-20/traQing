import { Text } from '../ui/label';
import { useEffect, useState } from 'preact/hooks';
import { formatCount, formatPercent } from '@/shared/format';
import { filterParams } from '@/shared/queries';
import type { RankingRow, SubscriptionsView } from '@/shared/types';
import { useApp, useTitle } from '../lib/app-context';
import { targetName } from '../lib/paths';
import { useQuery } from '../lib/query';
import { usePage, useSearchState } from '../lib/use-search-state';
import { Icon } from '../ui/icon';
import { PagedRanking } from '../ui/paged-ranking';
import { Segmented } from '../ui/tabs';

const levels = [
  { value: '0', label: 'なし' },
  { value: '1', label: '未読管理', short: '未読' },
  { value: '2', label: '通知' },
] as const;
type Level = (typeof levels)[number]['value'];

const withLevel = (view: SubscriptionsView, id: string, level: number): SubscriptionsView => {
  const row = view.rows.find(({ target }) => target.id === id);
  if (!row) return view;
  const change = (level ? row.count : 0) - (row.level ? row.count : 0);
  return {
    ...view,
    subscribed: view.subscribed + change,
    rows: view.rows.map((other) => (other === row ? { ...row, level } : other)),
  };
};

// 押した時点で表示を変え、失敗したら元に戻す。
const LevelSelect = ({ row }: { row: RankingRow }) => {
  const { me, store } = useApp();
  const [level, setLevel] = useState(row.level ?? 0);
  const [failed, setFailed] = useState(false);
  useEffect(() => setLevel(row.level ?? 0), [row.level]);
  const change = async (next: number) => {
    const before = level;
    setLevel(next);
    setFailed(false);
    const res = await fetch(`/api/subscriptions/${row.target.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ level: next }),
    }).catch(() => undefined);
    if (res?.ok) {
      store.revise('subscriptions', (view) => withLevel(view, row.target.id, next));
      return;
    }
    setLevel(before);
    setFailed(true);
  };
  if (!row.target.ref) return null;
  return (
    <div class="row-action" data-user={me.name}>
      {failed && <small role="alert">変更できませんでした</small>}
      <Segmented
        label={`${targetName(row.target)}の通知`}
        value={String(level) as Level}
        options={[...levels]}
        onChange={(next) => void change(Number(next))}
      />
    </div>
  );
};

const views = [
  { value: 'all', label: 'すべて', icon: undefined, level: undefined },
  { value: 'unread', label: '未読管理', icon: 'unread', level: 1 },
  { value: 'notify', label: '通知', icon: 'bell', level: 2 },
] as const;

const SubscriptionsPage = () => {
  const { filter } = useApp();
  const { search, update } = useSearchState();
  const page = usePage(20);
  const view = views.find(({ value }) => value === search.get('level')) ?? views[0];
  const query = useQuery('subscriptions', {
    ...filterParams(filter),
    limit: page.limit,
    offset: page.offset,
    level: view.level,
  });
  const { data } = query;
  const rate = data?.posts ? data.subscribed / data.posts : 0;
  useTitle('通知管理');
  return (
    <>
      <h1 class="sr-only">通知管理</h1>
      <section id="page-header" class="panel coverage" aria-label="届いている投稿">
        <p>
          <Icon name="bell" />
          <Text>届いている投稿</Text>
          <strong class="text">{data ? formatPercent(rate) : '–'}</strong>
          <Text>{data ? `${formatCount(data.subscribed)} / ${formatCount(data.posts)}` : '–'}</Text>
        </p>
        <div class="meter" style={{ '--share': rate }} />
      </section>
      <section class="panel subscriptions">
        <header class="panel-header">
          <Segmented
            label="表示するチャンネル"
            value={view.value}
            options={views.map(({ value, label, icon }) => ({ value, label, icon }))}
            onChange={(level) => update({ level: level === 'all' ? undefined : level, page: undefined })}
          />
        </header>
        <PagedRanking
          query={query}
          bare
          compare={false}
          extra={(row) => <LevelSelect key={row.target.id} row={row} />}
          {...page}
        />
      </section>
    </>
  );
};

export default SubscriptionsPage;
