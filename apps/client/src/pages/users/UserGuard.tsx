import type { FC } from 'react';
import { Link, Outlet, useParams } from 'react-router';
import type { User } from 'traq-bot-ts';
import { PageLoader } from '@/components/PageLoader';
import { useCanonicalUrl } from '@/hooks/useCanonicalUrl';
import { useMeData, useUsersData } from '@/hooks/useServerData';
import { assert } from '@/lib/invariant';
import { findByUrlName } from '@/utils/indexByIdAndName';

export type UserContext = {
  user: User;
};

export const UserGuard: FC = () => {
  const { username } = useParams<{ username: string }>();
  assert(username);
  const { data: me } = useMeData();
  const self = me?.name === username;
  const { data: users } = useUsersData(!self);
  const user = self ? me : users && findByUrlName(users, username);
  useCanonicalUrl(user?.name);

  if (!user && !users) return <PageLoader />;

  return (
    <div className="traqing-loading-host">
      {user ? (
        <Outlet context={{ user } satisfies UserContext} />
      ) : (
        <div className="min-h-screen flex flex-col justify-center items-center gap-4">
          <div className="text-2xl font-semibold">
            <span>@{username}</span>
            <span> というユーザーが見つかりません</span>
          </div>
          <div>
            <Link to="/" className="underline text-blue-500">
              トップページに戻る
            </Link>
          </div>
        </div>
      )}
    </div>
  );
};
