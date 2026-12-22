import type { FC } from 'react';
import { Link, useParams } from 'react-router';
import { PageLoader } from '@/components/PageLoader';
import { useCanonicalUrl } from '@/hooks/useCanonicalUrl';
import { useMessageStampsData } from '@/hooks/useServerData';
import { assert } from '@/lib/invariant';
import { StampDetail } from '@/pages/stamps/StampDetail';
import { findByUrlName } from '@/utils/indexByIdAndName';

export const StampDetailPage: FC = () => {
  const { stampName } = useParams<{ stampName: string }>();
  assert(stampName);
  const { data: stamps } = useMessageStampsData();
  const stamp = stamps && findByUrlName(stamps, stampName);
  useCanonicalUrl(stamp?.name);

  if (!stamps) return <PageLoader />;

  return (
    <div className="traqing-loading-host">
      {!stamp && (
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
      {stamp && <StampDetail stampId={stamp.id} />}
    </div>
  );
};
