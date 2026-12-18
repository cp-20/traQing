import type { FC } from 'react';
import { Navigate, useParams } from 'react-router';
import { PageLoader } from '@/components/PageLoader';
import { useMeData } from '@/hooks/useServerData';
import { assert } from '@/lib/invariant';

export const YourRecapPage: FC = () => {
  const { data: me } = useMeData();
  const { year } = useParams<{ year: string }>();
  assert(year);

  if (!me) return <PageLoader />;

  const redirectTo = `/users/${encodeURIComponent(me.name)}/recap/${encodeURIComponent(year)}`;

  return <Navigate replace to={redirectTo} />;
};
