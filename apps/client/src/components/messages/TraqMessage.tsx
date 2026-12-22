import { Skeleton, Text } from '@mantine/core';
import type { FC, ReactNode } from 'react';
import { NearViewport } from '@/components/NearViewport';
import { useChannels } from '@/hooks/useChannels';
import { useMessage } from '@/hooks/useMessage';
import { useUsers } from '@/hooks/useUsers';
import { StampImage } from '../StampImage';
import { UserAvatar } from '../UserAvatar';
import { MessageFileSummary, MessageFiles } from './MessageFiles';
import { useRenderedMessage } from './MessageProvider';
import { UrlPreview } from './UrlPreview';
import './stamp.scss';
import './TraqMessage.css';

const formatDate = (date: Date) => {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  const hour = date.getHours().toString().padStart(2, '0');
  const minute = date.getMinutes().toString().padStart(2, '0');
  return `${year}/${month}/${day} ${hour}:${minute}`;
};

type TraqMessageProps = {
  messageId: string;
  annotation?: ReactNode;
};

export const DeferredMessage: FC<TraqMessageProps> = (props) => (
  <NearViewport fallback={<TraqMessageSkeleton />}>
    <TraqMessage {...props} />
  </NearViewport>
);

export const TraqMessage: FC<TraqMessageProps> = ({ messageId, annotation }) => {
  const { getUserFromId } = useUsers();
  const { getChannelName } = useChannels();
  const { message } = useMessage(messageId);
  const markdown = useRenderedMessage(message?.content);
  const user = message && getUserFromId(message.userId);
  if (!message || !user || !markdown) return <TraqMessageSkeleton />;

  const channel = getChannelName(message.channelId);
  const quotedMessages = markdown.embeddings
    .filter((e) => e.type === 'message')
    .map((e) => <QuotedMessage key={e.id} messageId={e.id} />);
  const fileIds = markdown.embeddings.filter((e) => e.type === 'file').map((e) => e.id);
  const urlRichPreviews = markdown.embeddings
    .filter((e) => e.type === 'url')
    .map((e, i) => <UrlPreview key={`${e.url}-${i}`} url={e.url} />);

  const date = new Date(message.createdAt);
  const formattedDate = formatDate(date);
  const aggregatedStamps = message.stamps.reduce((acc, s) => {
    const current = acc.get(s.stampId);
    const createdAt = new Date(s.createdAt).getTime();
    acc.set(s.stampId, {
      count: (current?.count ?? 0) + s.count,
      firstCreatedAt: current === undefined ? createdAt : Math.min(current.firstCreatedAt, createdAt),
    });
    return acc;
  }, new Map<string, { count: number; firstCreatedAt: number }>());
  const sortedStamps = [...aggregatedStamps.entries()].sort(
    ([aStampId, a], [bStampId, b]) => a.firstCreatedAt - b.firstCreatedAt || aStampId.localeCompare(bStampId),
  );

  return (
    <div className="traq-message-card p-4 rounded-md flex flex-col">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1 items-center">
          <UserAvatar user={user} size={24} />
          <Text fw="bold">{user.displayName}</Text>
          <Text>(@{user.name})</Text>
          <Text c="dimmed" fz="sm">
            {formattedDate}
          </Text>
          {annotation && <div className="ml-auto">{annotation}</div>}
        </div>
        <div className="flex flex-col gap-4 min-w-0 flex-1">
          {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Markdownレンダリング処理を外部でやるため */}
          <div className="traq-markdown" dangerouslySetInnerHTML={{ __html: markdown.renderedText }} />
          {quotedMessages.length > 0 && <div className="space-y-2">{quotedMessages}</div>}
          {fileIds.length > 0 && <MessageFiles fileIds={fileIds} />}
          {urlRichPreviews}
        </div>
      </div>
      <div className="flex gap-1 flex-wrap mt-2">
        {sortedStamps.map(([stampId, { count }]) => (
          <div className="traq-message-stamp flex items-center gap-1.5 rounded" key={stampId}>
            <StampImage stampId={stampId} size={20} className="size-5" />
            <span className="font-semibold text-sm">{count}</span>
          </div>
        ))}
      </div>
      <div className="traq-message-footer flex flex-wrap gap-1 justify-between mt-auto pt-1">
        <a href={`https://q.trap.jp/messages/${messageId}`} className="font-medium hover:underline">
          traQで開く
        </a>
        <span>#{channel}</span>
      </div>
    </div>
  );
};

type QuotedMessageProps = { messageId: string };

const QuotedMessage: FC<QuotedMessageProps> = ({ messageId }) => {
  const { getUserFromId } = useUsers();
  const { getChannelName } = useChannels();
  const { message } = useMessage(messageId);
  const markdown = useRenderedMessage(message?.content);
  if (!message || !markdown) {
    return <Skeleton h={80} />;
  }

  const user = getUserFromId(message.userId);
  if (user === undefined) {
    return <Skeleton h={80} />;
  }

  const channel = getChannelName(message.channelId);
  const fileIds = markdown.embeddings.filter((e) => e.type === 'file').map((e) => e.id);
  const hasQuote = markdown.embeddings.some((e) => e.type === 'message');

  return (
    <div className="traq-message-quote pl-2 py-1">
      <div className="flex gap-1">
        <div>
          <UserAvatar user={user} size={20} />
        </div>
        <Text fz="sm" fw="bold">
          {user.displayName}
        </Text>
        <Text fz="sm">(@{user.name})</Text>
      </div>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Markdownレンダリング処理を外部でやるため */}
      <div className="traq-markdown traq-markdown-quoted" dangerouslySetInnerHTML={{ __html: markdown.renderedText }} />
      {hasQuote && <div className="traq-message-quote pl-4 my-2">引用メッセージ</div>}
      {fileIds.length > 0 && <MessageFileSummary fileIds={fileIds} />}
      <Text c="dimmed" fz="xs" className="flex gap-1">
        <span>#{channel}</span>
        <span> - </span>
        <span>{formatDate(new Date(message.createdAt))}</span>
        <a className="font-semibold ml-2" href={`https://q.trap.jp/messages/${message.id}`}>
          メッセージへ
        </a>
      </Text>
    </div>
  );
};

export const TraqMessageSkeleton: FC = () => (
  <div className="traq-message-card p-4 rounded-md flex flex-col gap-3" aria-hidden>
    <div className="flex items-center gap-2">
      <Skeleton w={24} h={24} circle />
      <Skeleton h={16} w="50%" />
    </div>
    <Skeleton h={12} />
    <Skeleton h={12} w="70%" />
    <div className="mt-auto">
      <Skeleton h={16} w={92} />
    </div>
  </div>
);
