import type { StampsQuery } from '@traq-ing/database';
import clsx from 'clsx';
import { type FC, useMemo } from 'react';
import { DeferredMessage, TraqMessage, TraqMessageSkeleton } from '@/components/messages/TraqMessage';
import { NearViewport } from '@/components/NearViewport';
import { type DateRange, dateRangeToQuery } from '@/composables/useDateRangePicker';
import { useStamps } from '@/hooks/useStamps';
import { StampImage } from '../StampImage';
import { MessageProvider } from './MessageProvider';

type Props = {
  range?: DateRange;
  stampId: string | null;
  channelId?: string;
  gaveUserId?: string;
  receivedUserId?: string;
  limit?: number;
  defer?: boolean;
};

const LoadingPosts = ({ limit = 10 }: { limit?: number }) => (
  <div className="flex flex-col gap-2">
    {Array.from({ length: limit }, (_, i) => (
      <TraqMessageSkeleton key={i} />
    ))}
  </div>
);

export const TopReactedMessages: FC<Props> = ({ defer, ...props }) => {
  const posts = (
    <MessageProvider>
      <Posts {...props} />
    </MessageProvider>
  );
  return defer ? <NearViewport fallback={<LoadingPosts limit={props.limit} />}>{posts}</NearViewport> : posts;
};

const Posts: FC<Props> = ({ range, stampId, channelId, gaveUserId, receivedUserId, limit }) => {
  const query = useMemo(
    () =>
      ({
        ...(range && dateRangeToQuery(range)),
        channelId,
        userId: gaveUserId,
        messageUserId: receivedUserId,
        stampId: stampId ?? undefined,
        groupBy: 'message',
        orderBy: 'count',
        limit: limit ?? 10,
      }) satisfies StampsQuery,
    [range, stampId, channelId, gaveUserId, receivedUserId, limit],
  );
  const { stamps, loading } = useStamps(query);

  if (loading && !stamps.length) return <LoadingPosts limit={limit} />;

  return (
    <div className={clsx('flex flex-col gap-2', loading && 'opacity-70')}>
      {stamps.map((s, i) => {
        const Message = i < 3 ? TraqMessage : DeferredMessage;
        return (
          <Message
            key={s.message}
            messageId={s.message}
            annotation={
              <div className="flex gap-1">
                {stampId && <StampImage stampId={stampId} />}
                <span className="font-semibold">{s.count}</span>
              </div>
            }
          />
        );
      })}
    </div>
  );
};
