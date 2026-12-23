import { Text } from '../ui/label';
import { useState } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import type { RawKind, RawParams } from '@/shared/queries';
import { dayOf, isoDay, parseIsoDay, startOfDay } from '@/shared/time';
import type { RawView, SearchHit, Target } from '@/shared/types';
import { Post, PostSkeleton } from '../message/message';
import { useApp, useHref, useTitle } from '../lib/app-context';
import { targetName, targetPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { useSearchState } from '../lib/use-search-state';
import { Icon } from '../ui/icon';
import { Empty, Load } from '../ui/load';
import { TargetLabel } from '../ui/ranking';
import { SearchBox } from '../ui/search';
import { Segmented } from '../ui/tabs';

type Option = { value: string; label: string };

const groups: Record<RawKind, Option[]> = {
  messages: [
    { value: '', label: 'まとめない' },
    { value: 'month', label: '月 (YYYY-MM)' },
    { value: 'day', label: '日 (YYYY-MM-DD)' },
    { value: 'hour', label: '時刻 (HH)' },
    { value: 'user', label: 'ユーザー' },
    { value: 'channel', label: 'チャンネル' },
  ],
  stamps: [
    { value: '', label: 'まとめない' },
    { value: 'month', label: '月 (YYYY-MM)' },
    { value: 'day', label: '日 (YYYY-MM-DD)' },
    { value: 'hour', label: '時刻 (HH)' },
    { value: 'user', label: 'つけた人' },
    { value: 'messageUser', label: 'もらった人' },
    { value: 'channel', label: 'チャンネル' },
    { value: 'stamp', label: 'スタンプ' },
    { value: 'message', label: '投稿' },
  ],
};

const targets = [
  { key: 'userId', type: 'user', label: { messages: '投稿した人', stamps: 'つけた人' } },
  { key: 'messageUserId', type: 'user', label: { stamps: 'もらった人' } },
  { key: 'channelId', type: 'channel', label: { messages: 'チャンネル', stamps: 'チャンネル' } },
  { key: 'stampId', type: 'stamp', label: { stamps: 'スタンプ' } },
] as const;

const bots: Option[] = [
  { value: '', label: 'すべて' },
  { value: 'false', label: 'Bot以外の投稿' },
  { value: 'true', label: 'Botの投稿' },
];

const limits = ['10', '100', '200', '500', '1000'];

const Select = ({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
}) => (
  <label class="field">
    <span>{label}</span>
    <select value={value} onChange={(event) => onChange(event.currentTarget.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  </label>
);

const PostCell = ({ id, count, rank }: { id: string; count: number; rank: number }) => {
  const { data } = useQuery('message', { id });
  if (data === null) return <Empty>削除された投稿</Empty>;
  return data ? <Post message={data} count={count} rank={rank} /> : <PostSkeleton />;
};

const TargetCell = ({ target }: { target: Target }) => {
  const href = useHref();
  const path = targetPath(target);
  return path ? (
    <a href={href(path)}>
      <TargetLabel target={target} />
    </a>
  ) : (
    <TargetLabel target={target} />
  );
};

type ResultProps = {
  rows: RawView['rows'];
  label?: string;
  limit: number;
  // このページの先頭の順位。
  first: number;
};

const Result = ({ rows, label, limit, first }: ResultProps) => {
  if (rows.length === 0) return <Empty />;
  if (rows[0]?.message) {
    return (
      <ol class="posts">
        {rows.slice(0, limit).map(
          ({ message, count }, index) =>
            message && (
              <li key={message}>
                <PostCell id={message} count={count} rank={first + index} />
              </li>
            ),
        )}
      </ol>
    );
  }
  if (!label) return <p class="figure">{formatCount(rows[0]?.count ?? 0)}</p>;
  return (
    <div class="table-wrap">
      <table class="table">
        <colgroup>
          <col />
          <col class="number-column" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{label}</th>
            <th scope="col" class="number">
              件数
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, limit).map((row, index) => (
            <tr key={index}>
              <td>{row.target ? <TargetCell target={row.target} /> : row.time}</td>
              <td class="number">{formatCount(row.count)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const CopyButton = ({ text }: { text: string }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <button type="button" class="button" onClick={copy}>
      <Icon name={copied ? 'check' : 'copy'} size={16} />
      <Text>{copied ? 'コピーしました' : 'コピー'}</Text>
    </button>
  );
};

const PlaygroundPage = () => {
  const { syncedAt, origin } = useApp();
  const { search, update } = useSearchState();
  const kind: RawKind = search.get('api') === 'stamps' ? 'stamps' : 'messages';
  const today = dayOf(syncedAt);
  const from = parseIsoDay(search.get('from') ?? '') ?? today - 29;
  const to = parseIsoDay(search.get('to') ?? '') ?? today;
  const limit = Number(limits.find((value) => value === search.get('limit')) ?? 100);
  const page = Math.max(0, Math.floor(Number(search.get('page'))) || 0);
  const group = groups[kind].find(({ value }) => value === search.get('groupBy')) ?? groups[kind][0];
  const orderBy = search.get('orderBy') === 'date' ? 'date' : undefined;
  const order = search.get('order') === 'asc' ? 'asc' : 'desc';
  const isBot = search.get('isBot');
  const visible = targets.filter(({ label }) => kind in label);

  const params: Omit<RawParams, 'kind'> = {
    ...Object.fromEntries(visible.map(({ key }) => [key, search.get(key) ?? undefined])),
    after: new Date(startOfDay(from)).toISOString(),
    before: new Date(startOfDay(to + 1)).toISOString(),
    isBot: isBot === 'true' ? true : isBot === 'false' ? false : undefined,
    groupBy: group?.value || undefined,
    orderBy,
    order,
    target: kind === 'messages' && search.get('target') === 'contentSum' ? 'contentSum' : undefined,
  };
  // 次のページがあるかを知るため、1件だけ多く取得する。
  const query = useQuery('raw', { ...params, kind, limit: limit + 1, offset: page * limit });
  const change = (changes: Record<string, string | undefined>) => update({ page: undefined, ...changes });
  const hasNext = (query.data?.rows.length ?? 0) > limit;

  const shown = Object.fromEntries(
    Object.entries({ ...params, limit, offset: page * limit || undefined }).filter(([, value]) => value !== undefined),
  );
  const code = `const query = ${JSON.stringify(shown, null, 2)};
const params = new URLSearchParams(query);
const result = await fetch(\`${origin}/api/${kind}?\${params}\`).then((res) => res.json());
console.log(result);`;

  useTitle('API');
  return (
    <>
      <h1 class="sr-only">API</h1>
      <section class="panel">
        <header id="page-header" class="panel-header">
          <Segmented<RawKind>
            label="集計するもの"
            value={kind}
            options={[
              { value: 'messages', label: '投稿', icon: 'message' },
              { value: 'stamps', label: 'スタンプ', icon: 'smile' },
            ]}
            onChange={(api) => change({ api: api === 'messages' ? undefined : api, groupBy: undefined })}
          />
        </header>
        <div class="fields">
          {visible.map(({ key, type, label }) => {
            const selected = search.get(key) ? query.data?.selected[key] : undefined;
            const name = (label as Partial<Record<RawKind, string>>)[kind] ?? '';
            return (
              <div key={key} class="field">
                <span>{name}</span>
                {search.get(key) ? (
                  <button
                    type="button"
                    class="scope"
                    aria-label={`${name}の条件を解除`}
                    onClick={() => change({ [key]: undefined })}
                  >
                    <Text>{selected ? targetName(selected) : '…'}</Text>
                    <Icon name="close" size={16} />
                  </button>
                ) : (
                  <SearchBox type={type} onSelect={(hit: SearchHit) => change({ [key]: hit.id })} />
                )}
              </div>
            );
          })}
          <label class="field">
            <span>開始日</span>
            <input
              type="date"
              value={isoDay(from)}
              max={isoDay(to)}
              onChange={(event) => change({ from: event.currentTarget.value })}
            />
          </label>
          <label class="field">
            <span>終了日</span>
            <input
              type="date"
              value={isoDay(to)}
              min={isoDay(from)}
              onChange={(event) => change({ to: event.currentTarget.value })}
            />
          </label>
          <Select label="Bot" value={isBot ?? ''} options={bots} onChange={(value) => change({ isBot: value })} />
          <Select
            label="まとめ方"
            value={group?.value ?? ''}
            options={groups[kind]}
            onChange={(value) => change({ groupBy: value })}
          />
          {kind === 'messages' && (
            <Select
              label="数えるもの"
              value={params.target ?? ''}
              options={[
                { value: '', label: '投稿の数' },
                { value: 'contentSum', label: '文字数' },
              ]}
              onChange={(value) => change({ target: value })}
            />
          )}
          <Select
            label="並び順"
            value={`${orderBy ?? 'count'}-${order}`}
            options={[
              { value: 'count-desc', label: '件数の多い順' },
              { value: 'count-asc', label: '件数の少ない順' },
              { value: 'date-asc', label: 'まとめた値の昇順' },
              { value: 'date-desc', label: 'まとめた値の降順' },
            ]}
            onChange={(value) => {
              const [by, direction] = value.split('-');
              change({ orderBy: by === 'date' ? by : undefined, order: direction === 'asc' ? direction : undefined });
            }}
          />
          <Select
            label="1ページの件数"
            value={String(limit)}
            options={limits.map((value) => ({ value, label: `${value}件` }))}
            onChange={(value) => change({ limit: value === '100' ? undefined : value })}
          />
        </div>
      </section>
      <section class="panel">
        <header class="panel-header">
          <h2>結果</h2>
          <nav class="pager" aria-label="ページ">
            <button
              type="button"
              class="icon-button"
              aria-label="前のページ"
              disabled={page === 0}
              onClick={() => update({ page: page > 1 ? String(page - 1) : undefined })}
            >
              <Icon name="left" />
            </button>
            <Text>{page + 1}</Text>
            <button
              type="button"
              class="icon-button"
              aria-label="次のページ"
              disabled={!hasNext}
              onClick={() => update({ page: String(page + 1) })}
            >
              <Icon name="right" />
            </button>
          </nav>
        </header>
        <Load query={query} skeleton={<div class="bone" style={{ width: '100%', height: group?.value ? 400 : 48 }} />}>
          {({ rows }) => (
            <Result rows={rows} limit={limit} first={page * limit + 1} label={group?.value ? group.label : undefined} />
          )}
        </Load>
      </section>
      <section class="panel">
        <header class="panel-header">
          <h2 class="heading">
            <Icon name="code" />
            <Text>コード</Text>
          </h2>
          <CopyButton text={code} />
        </header>
        <pre class="code">
          <code>{code}</code>
        </pre>
      </section>
    </>
  );
};

export default PlaygroundPage;
