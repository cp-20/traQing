import { Text } from '../ui/label';
import { filterParams } from '@/shared/queries';
import { useApp, useCanonical, useHref, useTitle } from '../lib/app-context';
import { channelPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import type { PageProps } from '../lib/router';
import { Activity } from '../ui/activity';
import { Icon } from '../ui/icon';
import { Existing } from '../ui/missing';
import { Heading, Panel } from '../ui/panel';
import { ShortenedPath } from '../ui/path';
import { Posts } from '../ui/posts';
import { TopRanking } from '../ui/ranking';

const Path = ({ path, archived }: { path: string; archived?: boolean }) => {
  const href = useHref();
  const names = path.split('/');
  return (
    <h1 class="channel-path">
      {archived ? <Icon name="archive" size={24} /> : <Icon name="hash" size={24} />}
      {archived && <span class="sr-only">アーカイブ済み</span>}
      {names.map((name, index) => (
        <span key={index}>
          {index > 0 && <i>/</i>}
          {index < names.length - 1 ? (
            <a href={href(channelPath(names.slice(0, index + 1).join('/')))}>{name}</a>
          ) : (
            name
          )}
        </span>
      ))}
    </h1>
  );
};

const ChannelPage = ({ params: { rest: name = '' } }: PageProps) => {
  const { filter, traqOrigin } = useApp();
  const href = useHref();
  const params = filterParams(filter);
  const channel = useQuery('channel', { name });
  const activity = useQuery('activity', { ...params, channel: name });
  const posts = useQuery('posts', { ...params, channel: name, limit: 6 });
  const lifetime = useQuery('lifetime', { channel: name });
  const path = channel.data?.channel.path;
  useCanonical(path?.split('/'));
  useTitle(`#${path ?? name}`);
  const children = channel.data?.children ?? [];
  return (
    <Existing query={channel} title="チャンネルが見つかりません">
      <header id="page-header" class="page-header">
        <Path path={path ?? name} archived={channel.data?.archived} />
        <p class="lead">
          {channel.data ? channel.data.topic : <span class="bone" style={{ width: 240, height: 16 }} />}
        </p>
        <div class="page-actions">
          <a
            class="button"
            target="_blank"
            rel="noopener"
            href={`${traqOrigin}/channels/${(path ?? name).split('/').map(encodeURIComponent).join('/')}`}
          >
            <Text>traQで開く</Text>
            <Icon name="external" size={16} />
          </a>
        </div>
      </header>
      <Activity
        query={activity}
        keys={['posts', 'stamps']}
        lifetime={lifetime.data ?? {}}
        facts={[{ label: '通知している人', icon: 'bell', value: lifetime.data?.subscribers }]}
      />
      <div class="columns columns-2">
        <Panel title="ユーザー" icon="users">
          <TopRanking params={{ ...params, kind: 'poster', channel: name, limit: 10 }} />
        </Panel>
        <Panel title="スタンプ" icon="smile">
          <TopRanking params={{ ...params, kind: 'stamp', channel: name, limit: 10 }} />
        </Panel>
      </div>
      {children.length > 0 && (
        <Panel title="子チャンネル" icon="hash">
          <div class="chips chips-panel">
            {children.map((child) => (
              <a key={child.id} class="chip" href={href(channelPath(child.path))}>
                <Icon name="hash" size={14} />
                <span class="text-clip">
                  <ShortenedPath {...child} under={path} />
                </span>
              </a>
            ))}
          </div>
        </Panel>
      )}
      <section class="section">
        <Heading
          title="スタンプの多い投稿"
          icon="message"
          path={`/messages?channel=${encodeURIComponent(path ?? name)}`}
        />
        <Posts query={posts} count={6} />
      </section>
    </Existing>
  );
};

export default ChannelPage;
