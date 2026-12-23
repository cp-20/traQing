import { Text } from '../ui/label';
import { filterParams } from '@/shared/queries';
import { civil, dayOf } from '@/shared/time';
import { useApp, useCanonical, useHref, useTitle } from '../lib/app-context';
import { groupPath, tagPath, userPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import type { PageProps } from '../lib/router';
import { Activity } from '../ui/activity';
import { Chips } from '../ui/chips';
import { Icon } from '../ui/icon';
import { Avatar } from '../ui/image';
import { Existing } from '../ui/missing';
import { Heading, Panel } from '../ui/panel';
import { Posts } from '../ui/posts';
import { TopRanking } from '../ui/ranking';

const UserPage = ({ params: { name = '' } }: PageProps) => {
  const { filter, syncedAt } = useApp();
  const href = useHref();
  const params = filterParams(filter);
  const user = useQuery('user', { name });
  const activity = useQuery('activity', { ...params, user: name });
  const posts = useQuery('posts', { ...params, receiver: name, limit: 6 });
  const lifetime = useQuery('lifetime', { user: name });
  const ref = user.data?.user;
  useCanonical(ref && [ref.name]);
  useTitle(ref ? `${ref.displayName} (@${ref.name})` : `@${name}`);
  const { year } = civil(dayOf(syncedAt));
  return (
    <Existing query={user} title="ユーザーが見つかりません">
      <header id="page-header" class="page-header profile">
        <Avatar user={ref ?? { name }} size={80} eager />
        <div>
          <h1>
            <bdi>{ref?.displayName ?? <span class="bone" style={{ width: 160, height: 24 }} />}</bdi>
            {ref?.bot && <span class="badge">BOT</span>}
          </h1>
          <p class="lead">@{ref?.name ?? name}</p>
          <div class="profile-chips">
            {!user.data && <span class="bone" />}
            <Chips label="グループ" icon="group" items={user.data?.groups}>
              {(group) => (
                <a key={group.id} class="chip" href={href(groupPath(group.name))}>
                  <span class="text-clip">@{group.name}</span>
                </a>
              )}
            </Chips>
            <Chips label="タグ" icon="tag" items={user.data?.tags}>
              {(tag) => (
                <a key={tag} class="chip" href={href(tagPath(tag))}>
                  <span class="text-clip">{tag}</span>
                </a>
              )}
            </Chips>
          </div>
        </div>
        <div class="page-actions">
          <a class="button" href={href(`${userPath(ref?.name ?? name)}/recap/${year}`)}>
            <Icon name="recap" />
            <Text>{year}年の振り返り</Text>
          </a>
        </div>
      </header>
      <Activity query={activity} keys={['posts', 'given', 'received']} lifetime={lifetime.data ?? {}} />
      <div class="columns">
        <Panel title="チャンネル" icon="hash">
          <TopRanking params={{ ...params, kind: 'channel', user: name, limit: 10 }} />
        </Panel>
        <Panel title="つけたスタンプ" icon="given">
          <TopRanking params={{ ...params, kind: 'stamp', giver: name, limit: 10 }} />
        </Panel>
        <Panel title="もらったスタンプ" icon="received">
          <TopRanking params={{ ...params, kind: 'stamp', receiver: name, limit: 10 }} />
        </Panel>
      </div>
      <div class="columns columns-2">
        <Panel title="つけた相手" icon="given">
          <TopRanking params={{ ...params, kind: 'receiver', giver: name, limit: 5 }} />
        </Panel>
        <Panel title="くれた人" icon="received">
          <TopRanking params={{ ...params, kind: 'giver', receiver: name, limit: 5 }} />
        </Panel>
      </div>
      <section class="section">
        <Heading
          title="スタンプの多い投稿"
          icon="message"
          path={`/messages?receiver=${encodeURIComponent(ref?.name ?? name)}`}
        />
        <Posts query={posts} count={6} />
      </section>
    </Existing>
  );
};

export default UserPage;
