import type { FC } from 'react';
import { Link, useParams } from 'react-router';
import { PageLoader } from '@/components/PageLoader';
import { useCanonicalUrl } from '@/hooks/useCanonicalUrl';
import { useChannels } from '@/hooks/useChannels';
import { assert } from '@/lib/invariant';
import { ChannelDetail } from '@/pages/channels/ChannelDetail';
import { findChannelIdByUrlPath } from '@/utils/channelPath';

export const ChannelDetailPage: FC = () => {
  const { '*': channelName } = useParams<{ '*': string }>();
  const { channels, getChannelName } = useChannels();
  assert(channelName);
  const channelId = channels && findChannelIdByUrlPath(channels, channelName);
  useCanonicalUrl(channelId && getChannelName(channelId)?.split('/'));

  if (!channels) return <PageLoader />;

  return (
    <div className="traqing-loading-host">
      {!channelId && (
        <div className="min-h-screen flex flex-col justify-center items-center gap-4">
          <div className="text-2xl font-semibold">
            <span>#{channelName}</span>
            <span> というチャンネルが見つかりません</span>
          </div>
          <div>
            <Link to="/" className="underline text-blue-500">
              トップページに戻る
            </Link>
          </div>
        </div>
      )}
      {channelId && <ChannelDetail channelId={channelId} />}
    </div>
  );
};
