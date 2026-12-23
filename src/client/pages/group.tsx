import { Text } from '../ui/label';
import { filterParams } from '@/shared/queries';
import { useApp, useCanonical, useTitle } from '../lib/app-context';
import { useQuery } from '../lib/query';
import type { PageProps } from '../lib/router';
import { Members } from '../ui/members';
import { Existing } from '../ui/missing';
import { Panel } from '../ui/panel';
import { TopRanking } from '../ui/ranking';

const GroupPage = ({ params: { name = '' } }: PageProps) => {
  const { filter } = useApp();
  const params = filterParams(filter);
  const group = useQuery('group', { name });
  const { data } = group;
  useCanonical(data && [data.group.name]);
  const title = `@${data?.group.name ?? name}`;
  useTitle(title);
  return (
    <Existing query={group} title="グループが見つかりません">
      <header id="page-header" class="page-header">
        <h1>{title}</h1>
        <p class="lead">{data ? data.description : <span class="bone" style={{ width: 240, height: 16 }} />}</p>
      </header>
      {/* 順位の行数は、人数が分かるまで決まらない。先に出すと、下にあるものの位置が後からずれる。 */}
      <div class="columns" hidden={!data}>
        <Panel title="投稿" icon="message">
          <TopRanking
            params={{ ...params, kind: 'poster', group: name, limit: 10, line: true }}
            expected={data?.members.length}
          />
        </Panel>
        <Panel title="つけたスタンプ" icon="given">
          <TopRanking
            params={{ ...params, kind: 'giver', group: name, limit: 10, line: true }}
            expected={data?.members.length}
          />
        </Panel>
        <Panel title="もらったスタンプ" icon="received">
          <TopRanking
            params={{ ...params, kind: 'receiver', group: name, limit: 10, line: true }}
            expected={data?.members.length}
          />
        </Panel>
      </div>
      {data && (
        <Panel
          title="メンバー"
          icon="users"
          action={
            <span class="panel-note">
              <Text>{data.members.length}</Text>
            </span>
          }
        >
          <Members members={data.members} admins={data.admins} />
        </Panel>
      )}
    </Existing>
  );
};

export default GroupPage;
