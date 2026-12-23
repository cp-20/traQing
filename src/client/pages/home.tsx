import { Text } from '../ui/label';
import { filterParams } from '@/shared/queries';
import { useApp, useHref, useTitle } from '../lib/app-context';
import { userPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { seriesNames } from '../lib/series';
import { Activity, MetricLabel } from '../ui/activity';
import { RollingCount } from '../ui/count';
import { Icon } from '../ui/icon';
import { Avatar } from '../ui/image';
import { Heading, Panel } from '../ui/panel';
import { Posts } from '../ui/posts';
import { ChangeRow, TopRanking } from '../ui/ranking';

const Mine = () => {
  const { me, filter } = useApp();
  const href = useHref();
  const { data, stale } = useQuery('activity', { ...filterParams(filter), user: me.name });
  return (
    <a class="panel mine" href={href(userPath(me.name))}>
      <Avatar user={me} size={48} eager />
      <bdi class="mine-name text-clip">{me.displayName}</bdi>
      {(['posts', 'given', 'received'] as const).map((key) => {
        const item = data?.series.find((series) => series.key === key);
        return (
          <span key={key} class="mine-metric" aria-busy={stale}>
            <MetricLabel {...seriesNames[key]} />
            <strong>
              {item ? (
                <RollingCount value={item.data.total} />
              ) : (
                <span class="bone" style={{ width: 48, height: 18 }} />
              )}
            </strong>
            <ChangeRow value={item && { count: item.data.total, previous: item.previous }} />
          </span>
        );
      })}
      <Icon name="right" />
    </a>
  );
};

const HomePage = () => {
  const { filter } = useApp();
  const params = filterParams(filter);
  const overview = useQuery('overview', params);
  // 期間の選択によらず、いま話題になっているものを出す。
  const hot = useQuery('posts', { period: '24h', bots: filter.bots, limit: 6 });
  useTitle('ダッシュボード');
  const { data } = overview;
  return (
    <>
      <h1 id="page-header" class="sr-only">
        ダッシュボード
      </h1>
      <Activity
        query={overview}
        keys={['posts', 'stamps']}
        facts={[
          { label: 'ユーザー', icon: 'users', compared: true, value: data?.posters },
          { label: 'チャンネル', icon: 'hash', compared: true, value: data?.channels },
        ]}
      />
      <Mine />
      <div class="columns">
        <Panel title="ユーザー" icon="users" path="/users">
          <TopRanking params={{ ...params, kind: 'poster', limit: 10, line: true }} />
        </Panel>
        <Panel title="チャンネル" icon="hash" path="/channels">
          <TopRanking params={{ ...params, kind: 'channel', limit: 10, line: true }} />
        </Panel>
        <Panel title="スタンプ" icon="smile" path="/stamps">
          <TopRanking params={{ ...params, kind: 'stamp', limit: 10, line: true }} />
        </Panel>
      </div>
      <section class="section">
        <header class="section-header">
          <Heading title="盛り上がっている投稿" icon="flame" path="/messages" />
          <span class="panel-note">
            <Icon name="clock" size={16} />
            <Text>24時間</Text>
          </span>
        </header>
        <Posts query={hot} count={6} />
      </section>
    </>
  );
};

export default HomePage;
