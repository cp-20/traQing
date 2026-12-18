import type { FC } from 'react';
import { Link, useParams } from 'react-router';
import { useGroups } from '@/hooks/useGroups';
import { assert } from '@/lib/invariant';
import { GroupDetail } from '@/pages/groups/GroupDetail';

export const GroupDetailPage: FC = () => {
  const { groupName } = useParams<{ groupName: string }>();
  assert(groupName);
  const { groups, getGroupId, getGroup } = useGroups();
  const groupId = getGroupId(groupName);

  return (
    <div className="traqing-loading-host">
      {groups && !groupId ? (
        <div className="min-h-screen flex flex-col justify-center items-center gap-4">
          <div className="text-2xl font-semibold">
            <span>@{groupName}</span>
            <span> というグループが見つかりません</span>
          </div>
          <div>
            <Link to="/" className="underline text-blue-500">
              トップページに戻る
            </Link>
          </div>
        </div>
      ) : (
        <GroupDetail groupName={groupName} group={groupId ? getGroup(groupId) : undefined} />
      )}
    </div>
  );
};
