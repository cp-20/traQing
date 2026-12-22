import type { FC } from 'react';
import { Link, useParams } from 'react-router';
import { useCanonicalUrl } from '@/hooks/useCanonicalUrl';
import { useGroupsData } from '@/hooks/useServerData';
import { assert } from '@/lib/invariant';
import { GroupDetail } from '@/pages/groups/GroupDetail';
import { findByUrlName } from '@/utils/indexByIdAndName';

export const GroupDetailPage: FC = () => {
  const { groupName } = useParams<{ groupName: string }>();
  assert(groupName);
  const { data: groups } = useGroupsData();
  const group = groups && findByUrlName(groups, groupName);
  useCanonicalUrl(group?.name);

  return (
    <div className="traqing-loading-host">
      {groups && !group ? (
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
        <GroupDetail groupName={group?.name ?? groupName} group={group} />
      )}
    </div>
  );
};
