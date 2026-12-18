import type { FC } from 'react';
import { Link, useParams } from 'react-router';
import { PageLoader } from '@/components/PageLoader';
import { useMessageStamps } from '@/hooks/useMessageStamps';
import { assert } from '@/lib/invariant';
import { StampDetail } from '@/pages/stamps/StampDetail';

export const StampDetailPage: FC = () => {
  const { stampName } = useParams<{ stampName: string }>();
  assert(stampName);
  const { getStampId, stamps } = useMessageStamps();
  const stampId = getStampId(stampName);

  if (!stamps) return <PageLoader />;

  return (
    <div className="traqing-loading-host">
      {!stampId && (
        <div className="min-h-screen flex flex-col justify-center items-center gap-4">
          <div className="text-2xl font-semibold">
            <span>:{stampName}:</span>
            <span> というスタンプが見つかりません</span>
          </div>
          <div>
            <Link to="/" className="underline text-blue-500">
              トップページに戻る
            </Link>
          </div>
        </div>
      )}
      {stampId && <StampDetail stampId={stampId} />}
    </div>
  );
};
