import { Text } from '../ui/label';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import { firstYear } from '@/shared/period';
import {
  getActivity,
  parseYear,
  type RecapComparison,
  type RecapDay,
  type RecapTotals,
  type RecapView,
} from '@/shared/recap';
import { civil, dayFrom, dayOf, weekdays } from '@/shared/time';
import type { RankingRow, StampRef } from '@/shared/types';
import { useApp, useCanonical, useHref, useTitle } from '../lib/app-context';
import { niceTicks } from '../lib/chart';
import { userPath } from '../lib/paths';
import { type Query, useQuery } from '../lib/query';
import type { PageProps } from '../lib/router';
import { seriesNames } from '../lib/series';
import { usePointed } from '../lib/use-pointed';
import { Icon, type IconName } from '../ui/icon';
import { Avatar } from '../ui/image';
import { Empty, Load, Retry } from '../ui/load';
import { Existing } from '../ui/missing';
import { Heading, Panel } from '../ui/panel';
import { PostList, PostsSkeleton } from '../ui/posts';
import { Change, Row, RowsSkeleton, Standing } from '../ui/ranking';
import { StampFilter } from '../ui/stamp-filter';
import { Segmented } from '../ui/tabs';
import { Peak, Tip, WhilePointed } from '../ui/tip';
import { NotFound } from './not-found';

const totals = [
  { key: 'posts', label: '投稿', icon: 'message' },
  { key: 'chars', label: '文字数', icon: 'letters' },
  { key: 'given', label: 'つけたスタンプ', icon: 'given' },
  { key: 'received', label: 'もらったスタンプ', icon: 'received' },
] as const satisfies { key: keyof RecapTotals; label: string; icon: IconName }[];

const Totals = ({ data, comparison }: { data?: RecapView; comparison?: RecapComparison }) => (
  <dl class="panel recap-totals">
    {totals.map(({ key, label, icon }) => {
      const rank = comparison?.ranks[key];
      return (
        <div key={key}>
          <dt>
            <Icon name={icon} size={16} />
            <Text>{label}</Text>
          </dt>
          <dd class="recap-total">
            {data ? (
              <strong>{formatCount(data.current[key])}</strong>
            ) : (
              <span class="bone" style={{ width: 96, height: 28 }} />
            )}
            {data && data.previous[key] > 0 && <Change count={data.current[key]} previous={data.previous[key]} />}
          </dd>
          <dd class="recap-rank" title="順位">
            {rank && <Standing value={rank} />}
          </dd>
        </div>
      );
    })}
  </dl>
);

type BarsProps = { label: string; values: number[]; describe: (index: number) => string; every: number };

const Bars = ({ label, values, describe, every }: BarsProps) => {
  const max = Math.max(...values);
  const peak = values.indexOf(max);
  const { pointed, listeners } = usePointed({ start: peak, length: values.length, across: 1, down: 0 });
  const top = niceTicks(max).at(-1) ?? 1;
  const position = (index: number) => (index + 0.5) / values.length;
  return (
    <div class="recap-bars">
      <Peak name={describe(peak)} count={max} />
      <div
        class="recap-plot"
        role="img"
        aria-label={`${label}。最多は${describe(peak)}の${formatCount(max)}件`}
        style={{ '--bars': values.length }}
        {...listeners}
      >
        {values.map((value, index) => (
          <span key={index} data-at={index} data-peak={index === peak || undefined}>
            <i style={{ '--value': value / top }} />
          </span>
        ))}
        {values.map((_, index) => (
          <small key={index}>{index % every === 0 && describe(index)}</small>
        ))}
        <WhilePointed by={pointed}>
          {(at) => (
            <Tip x={position(at)} top={`calc((100% - 24px) * ${1 - (values[at] ?? 0) / top})`}>
              <span>{describe(at)}</span>
              <strong>{formatCount(values[at] ?? 0)}</strong>
            </Tip>
          )}
        </WhilePointed>
      </div>
    </div>
  );
};

const monthOf = (index: number) => `${index + 1}月`;
const hourOf = (index: number) => `${index}時`;

const Rhythm = ({ data, months }: { data: RecapView; months: number[] }) => {
  const series = { posts: months, given: data.givenMonths, received: data.receivedMonths };
  const available = (Object.keys(series) as (keyof typeof series)[]).filter((key) => series[key].some(Boolean));
  const [selected, setSelected] = useState(available[0] ?? 'posts');
  return (
    <div class="columns columns-2" data-controls={available.length > 1 || undefined}>
      <Panel
        title="月ごと"
        icon="calendar"
        action={
          available.length > 1 && (
            <Segmented
              label="月ごとに数えるもの"
              value={selected}
              // 件数の見出しがすぐ上にあるので、短い名前で足りる。
              options={available.map((value) => {
                const { label, short, icon } = seriesNames[value];
                return { value, label: short ?? label, icon };
              })}
              onChange={setSelected}
            />
          )
        }
      >
        <Bars
          label={`${seriesNames[selected].label}の月ごとの推移`}
          values={series[selected]}
          describe={monthOf}
          every={1}
        />
      </Panel>
      {data.current.posts > 0 && (
        <Panel title="時刻ごと" icon="clock">
          <Bars label="投稿した時刻" values={data.hours} describe={hourOf} every={6} />
        </Panel>
      )}
    </div>
  );
};

const nameOf = ({ month, day, weekday }: RecapDay) => `${month}月${day}日 (${weekdays[weekday]})`;

const Calendar = ({ year, counts }: { year: number; counts: number[] }) => {
  const { days, activeDays, longestStreak, peak } = useMemo(() => getActivity(year, counts), [year, counts]);
  const { pointed, listeners } = usePointed({ start: peak, length: days.length, across: 7, down: 1 });
  const top = days[peak];
  const halves = [days.filter(({ month }) => month <= 6), days.filter(({ month }) => month > 6)];
  return (
    <Panel
      title="投稿した日"
      icon="calendarCheck"
      action={
        <span class="streaks">
          <span>
            <Icon name="calendarCheck" size={16} />
            <Text>{activeDays}日</Text>
          </span>
          <span>
            <Icon name="flame" size={16} />
            <Text>最長{longestStreak}日連続</Text>
          </span>
          {top && <Peak name={nameOf(top)} count={top.count} />}
        </span>
      }
    >
      <div
        class="calendar"
        role="img"
        aria-label={`日ごとの投稿。${activeDays}日投稿し、最長は${longestStreak}日連続`}
        {...listeners}
      >
        {halves.map((half, index) => {
          const weeks = (half.at(-1)?.week ?? 0) + 1;
          return (
            <div key={index} class="calendar-half" style={{ '--weeks': weeks }}>
              {half.map((day) => (
                <>
                  {day.day === 1 && (
                    <span key={`month-${day.month}`} style={{ gridColumn: `${day.week + 1} / span 3` }}>
                      {day.month}月
                    </span>
                  )}
                  <i
                    key={day.index}
                    style={{ gridColumn: day.week + 1, gridRow: day.weekday + 2 }}
                    data-level={day.level}
                    data-at={day.index}
                    data-peak={day.index === peak || undefined}
                  />
                </>
              ))}
              <WhilePointed by={pointed}>
                {(at) => {
                  const active = half.find((day) => day.index === at);
                  return (
                    active && (
                      <Tip x={(active.week + 0.5) / weeks} top={`calc(20px + (100% - 20px) * ${active.weekday / 7})`}>
                        <span>{nameOf(active)}</span>
                        <strong>{formatCount(active.count)}</strong>
                      </Tip>
                    )
                  );
                }}
              </WhilePointed>
            </div>
          );
        })}
      </div>
    </Panel>
  );
};

// 人より多い順に並べたときは、平均との比を持つ。
type TopRow = RankingRow & { ratio?: number };

const valueOf = (row: TopRow) => row.ratio ?? row.count;

type TopListProps = {
  title: string;
  icon: IconName;
  // 全部で何種類あるか。
  size?: string;
  rows: TopRow[];
  children?: (row: TopRow) => ComponentChildren;
};

const More = ({ open, rest, onToggle }: { open: boolean; rest: number; onToggle: () => void }) => (
  <button type="button" class="expand" aria-expanded={open} onClick={onToggle}>
    <Text>{open ? '折りたたむ' : `+${rest}`}</Text>
    <Icon name="down" />
  </button>
);

const TopList = ({ title, icon, size, rows, children }: TopListProps) => {
  const [open, setOpen] = useState(false);
  const [first] = rows;
  if (!first) return null;
  return (
    <Panel
      title={title}
      icon={icon}
      action={
        size && (
          <span class="panel-note">
            <Text>全{size}</Text>
          </span>
        )
      }
    >
      <ol class="rows">
        {rows.slice(0, open ? 10 : 5).map((row) => (
          <Row key={row.target.id} row={row} value={valueOf(row)} max={valueOf(first)} compare={false}>
            {children?.(row)}
          </Row>
        ))}
      </ol>
      {rows.length > 5 && <More open={open} rest={rows.length - 5} onToggle={() => setOpen(!open)} />}
    </Panel>
  );
};

const Stamps = ({ data, comparison }: { data: RecapView; comparison: Query<RecapComparison> }) => {
  const [mode, setMode] = useState<'count' | 'ratio'>('count');
  const source = mode === 'ratio' ? comparison.data : data;
  const ratio = (row: TopRow) =>
    row.ratio !== undefined && (
      <span class="row-action" title="1人あたりの平均との比">
        <span class="wide-only">平均の</span>
        {row.ratio.toFixed(1)}倍
      </span>
    );
  return (
    <section class="section">
      <header class="section-header">
        <Heading title="スタンプ" icon="smile" />
        <Segmented
          label="スタンプの並び順"
          value={mode}
          options={[
            { value: 'count', label: '多い' },
            { value: 'ratio', label: '人より多い' },
          ]}
          onChange={setMode}
        />
      </header>
      {source ? (
        <div class="columns columns-2">
          <TopList
            title="つけたスタンプ"
            icon="given"
            size={`${formatCount(data.givenStampCount)}種類`}
            rows={source.givenStamps}
          >
            {ratio}
          </TopList>
          <TopList
            title="もらったスタンプ"
            icon="received"
            size={`${formatCount(data.receivedStampCount)}種類`}
            rows={source.receivedStamps}
          >
            {ratio}
          </TopList>
        </div>
      ) : comparison.error === undefined ? (
        <RowsSkeleton count={5} />
      ) : (
        <Retry onRetry={comparison.retry} />
      )}
    </section>
  );
};

// 3列でも2列でも余らない数。
const shownPosts = 6;

const Highlights = ({ user, year, data }: { user: string; year: number; data: RecapView }) => {
  const [stamp, setStamp] = useState<StampRef>();
  const [open, setOpen] = useState(false);
  const filtered = useQuery('recapPosts', stamp ? { user, year, stamp: stamp.name } : null);
  const query = stamp ? filtered : { data: data.highlights, stale: false, error: undefined, retry: () => undefined };
  const rest = (query.data?.rows.length ?? 0) - shownPosts;
  return (
    <section class="section">
      <header class="section-header">
        <Heading title="スタンプの多い投稿" icon="message" />
      </header>
      <StampFilter stamps={data.receivedStamps} count={10} selected={stamp} onSelect={setStamp} />
      <Load query={query} skeleton={<PostsSkeleton count={shownPosts} />}>
        {(posts) =>
          posts.rows.length === 0 ? (
            <Empty />
          ) : (
            <PostList posts={{ ...posts, rows: open ? posts.rows : posts.rows.slice(0, shownPosts) }} />
          )
        }
      </Load>
      {rest > 0 && <More open={open} rest={rest} onToggle={() => setOpen(!open)} />}
    </section>
  );
};

const Recap = ({ name, year }: { name: string; year: number }) => {
  const { syncedAt } = useApp();
  const href = useHref();
  const user = useQuery('user', { name });
  const recap = useQuery('recap', { user: name, year });
  const comparison = useQuery('recapComparison', { user: name, year });
  const ref = user.data?.user;
  const { data } = recap;
  useCanonical(ref && [ref.name]);
  useTitle(`${ref?.displayName ?? `@${name}`} の${year}年`);
  const latest = civil(dayOf(syncedAt)).year;
  const path = userPath(ref?.name ?? name);
  const months = useMemo(() => (data ? getActivity(year, data.days).months : []), [year, data]);
  const total = data ? data.current.posts + data.current.given + data.current.received : 0;
  const link = (target: number, icon: 'left' | 'right') => (
    <a class="button" href={`${path}/recap/${target}`} aria-label={`${target}年の振り返り`}>
      {icon === 'left' && <Icon name="left" />}
      <Text>{target}年</Text>
      {icon === 'right' && <Icon name="right" />}
    </a>
  );
  return (
    <Existing query={user} title="ユーザーが見つかりません">
      <header id="page-header" class="page-header profile">
        <Avatar user={ref ?? { name }} size={80} eager />
        <div>
          <h1>{year}年の振り返り</h1>
          <p class="lead">
            <a href={href(path)}>{ref?.displayName ?? `@${name}`}</a>
          </p>
        </div>
        <nav class="page-actions" aria-label="振り返りの年">
          {year > firstYear && link(year - 1, 'left')}
          {year < latest && link(year + 1, 'right')}
        </nav>
      </header>
      {recap.error !== undefined && !data ? (
        <Retry onRetry={recap.retry} />
      ) : (
        <>
          <Totals data={data} comparison={comparison.data} />
          {data && total === 0 && <Empty />}
          {data && total > 0 && (
            <>
              <Rhythm data={data} months={months} />
              {data.current.posts > 0 && <Calendar year={year} counts={data.days} />}
              <div class="columns columns-2">
                <TopList
                  title="投稿したチャンネル"
                  icon="hash"
                  size={`${formatCount(data.channelCount)}件`}
                  rows={data.channels}
                />
                <TopList title="スタンプをつけたチャンネル" icon="given" rows={data.stampChannels} />
              </div>
              <Stamps data={data} comparison={comparison} />
              {data.highlights.rows.length > 0 && <Highlights user={name} year={year} data={data} />}
            </>
          )}
          {!data && <div class="recap-skeleton bone" />}
        </>
      )}
    </Existing>
  );
};

const RecapPage = ({ params }: PageProps) => {
  const { syncedAt } = useApp();
  const year = parseYear(params.year);
  // サービス開始前と、まだ来ていない年には記録がない。
  if (!year || startsLater(year, syncedAt)) {
    return <NotFound title="この年の振り返りはありません" />;
  }
  return <Recap key={`${params.name}/${year}`} name={params.name ?? ''} year={year} />;
};

const startsLater = (year: number, now: number) => year < firstYear || dayFrom(year, 1, 1) > dayOf(now);

export default RecapPage;
