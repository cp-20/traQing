import { filterParams } from '@/shared/queries';
import { useApp, useCanonical, useHref, useTitle } from '../lib/app-context';
import { userPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import type { PageProps } from '../lib/router';
import { Activity } from '../ui/activity';
import { Avatar, Stamp } from '../ui/image';
import { Existing } from '../ui/missing';
import { Heading, Panel } from '../ui/panel';
import { Posts } from '../ui/posts';
import { TopRanking } from '../ui/ranking';

const StampPage = ({ params: { name = '' } }: PageProps) => {
  const { filter } = useApp();
  const href = useHref();
  const params = filterParams(filter);
  const stamp = useQuery('stamp', { name });
  const activity = useQuery('activity', { ...params, stamp: name });
  const posts = useQuery('posts', { ...params, stamp: name, limit: 6 });
  const lifetime = useQuery('lifetime', { stamp: name });
  const ref = stamp.data?.stamp;
  const creator = stamp.data?.creator;
  useCanonical(ref && [ref.name]);
  useTitle(`:${ref?.name ?? name}:`);
  return (
    <Existing query={stamp} title="スタンプが見つかりません">
      <header id="page-header" class="page-header profile">
        <Stamp stamp={ref ?? null} size={80} eager />
        <div>
          <h1>:{ref?.name ?? name}:</h1>
          <p class="lead">
            {creator && (
              <a class="creator" href={href(userPath(creator.name))}>
                <span>作者</span>
                <Avatar user={creator} size={20} />
                <bdi>{creator.displayName}</bdi>
              </a>
            )}
          </p>
        </div>
      </header>
      <Activity query={activity} keys={['stamps']} lifetime={lifetime.data ?? {}} />
      <div class="columns">
        <Panel title="つけた人" icon="given">
          <TopRanking params={{ ...params, kind: 'giver', stamp: name, limit: 10 }} />
        </Panel>
        <Panel title="もらった人" icon="received">
          <TopRanking params={{ ...params, kind: 'receiver', stamp: name, limit: 10 }} />
        </Panel>
        <Panel title="チャンネル" icon="hash">
          <TopRanking params={{ ...params, kind: 'stampChannel', stamp: name, limit: 10 }} />
        </Panel>
      </div>
      <section class="section">
        <Heading title="投稿" icon="message" path={`/messages?stamp=${encodeURIComponent(ref?.name ?? name)}`} />
        <Posts query={posts} count={6} stamp={ref} />
      </section>
    </Existing>
  );
};

export default StampPage;
