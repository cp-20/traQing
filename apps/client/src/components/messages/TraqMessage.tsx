import { Skeleton, Text } from '@mantine/core';
import type { Store, traQMarkdownIt } from '@traptitech/traq-markdown-it';
import { type FC, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useChannels } from '@/hooks/useChannels';
import { useGroups } from '@/hooks/useGroups';
import { useMessage } from '@/hooks/useMessage';
import { useMessageStamps } from '@/hooks/useMessageStamps';
import { useUsers } from '@/hooks/useUsers';
import './TraqMessage.css';
import { useOpenGraph } from '@/hooks/useOpenGraph';
import { StampImage } from '../StampImage';
import { UserAvatar } from '../UserAvatar';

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

export const TraqMessage: FC<TraqMessageProps> = ({ messageId, annotation }) => {
  const messageContainerRef = useRef<HTMLDivElement>(null);
  const { getUserFromId, users } = useUsers();
  const { me } = useAuth();
  const { message } = useMessage(messageId);
  const { groups } = useGroups();
  const { channels, getChannelName } = useChannels();
  const { stamps } = useMessageStamps();

  const store: Readonly<Store> | null = useMemo(() => {
    if (
      users === undefined ||
      groups === undefined ||
      me === undefined ||
      channels === undefined ||
      stamps === undefined
    )
      return null;

    const store: Store = {
      // biome-ignore lint/style/noNonNullAssertion: 簡便のため
      getUser: (userId) => users.find((u) => u.id === userId)!,
      // biome-ignore lint/style/noNonNullAssertion: 簡便のため
      getChannel: (channelId: string) => channels.find((c) => c.id === channelId)!,
      // biome-ignore lint/style/noNonNullAssertion: 簡便のため
      getUserGroup: (groupId: string) => groups.find((g) => g.id === groupId)!,
      // biome-ignore lint/style/noNonNullAssertion: 簡便のため
      getMe: () => me!,
      // biome-ignore lint/style/noNonNullAssertion: 簡便のため
      getStampByName: (name: string) => stamps.find((s) => s.name === name)!,
      // biome-ignore lint/style/noNonNullAssertion: 簡便のため
      getUserByName: (name: string) => users.find((u) => u.name === name)!,
      generateUserHref: (id: string) => `https://q.trap.jp/user/${id}`,
      generateUserGroupHref: (id: string) => `https://q.trap.jp/group/${id}`,
      generateChannelHref: (id: string) => `https://q.trap.jp/channel/${id}`,
      generateStampHref: (fileId: string) => {
        const stamp = stamps.find((s) => s.fileId === fileId);
        if (stamp === undefined) return `/api/files/${fileId}`;
        return `https://image-proxy.trap.jp/stamp/${stamp.id}?format=webp&width=64&height=64`;
      },
    };

    return store;
  }, [users, groups, me, channels, stamps]);

  const [markdownIt, setMarkdownIt] = useState<traQMarkdownIt | null>(null);
  useEffect(() => {
    import('@traptitech/traq-markdown-it').then(({ traQMarkdownIt }) => {
      if (store === null) return;
      setMarkdownIt(new traQMarkdownIt(store, undefined, 'https://q.trap.jp'));
    });
  }, [store]);

  if (message === undefined) {
    return <TraqMessageSkeleton />;
  }
  const user = getUserFromId(message.userId);
  if (user === undefined) {
    return <TraqMessageSkeleton />;
  }
  if (markdownIt === null) {
    return <TraqMessageSkeleton />;
  }

  const channel = getChannelName(message.channelId);

  const markdown = markdownIt.render(message.content);

  const quotedMessages = markdown.embeddings
    .filter((e) => e.type === 'message')
    .map((e) => <QuotedMessage key={e.id} messageId={e.id} markdownIt={markdownIt} />);
  const attachedImages = markdown.embeddings
    .filter((e) => e.type === 'file')
    .map((e) => (
      <div key={e.id} className="max-w-64">
        <img src={`/api/files/${e.id}`} alt="" />
      </div>
    ));
  const urlRichPreviews = markdown.embeddings
    .filter((e) => e.type === 'url')
    .map((e) => <UrlRichPreview key={e.url} url={e.url} />);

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
      <div className="flex flex-col gap-2" ref={messageContainerRef}>
        <div className="flex gap-1 items-center">
          <UserAvatar user={user} size={24} />
          <Text fw="bold">{user.displayName}</Text>
          <Text>(@{user.name})</Text>
          <Text c="dimmed" fz="sm">
            {formattedDate}
          </Text>
          {annotation && <div className="ml-auto">{annotation}</div>}
        </div>
        <div className="flex flex-col gap-1 min-w-0 flex-1">
          {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Markdownレンダリング処理を外部でやるため */}
          <div className="traq-markdown" dangerouslySetInnerHTML={{ __html: markdown.renderedText }} />
          <div className="space-y-2">{quotedMessages}</div>
          <div className="flex flex-wrap gap-2">{attachedImages}</div>
          <div>{urlRichPreviews}</div>
        </div>
      </div>
      <div className="flex gap-1 flex-wrap">
        {sortedStamps.map(([stampId, { count }]) => (
          <div className="traq-message-stamp flex items-center gap-1 px-2 py-1 rounded" key={stampId}>
            <StampImage stampId={stampId} size={16} className="size-4" />
            <span className="font-semibold text-sm">{count}</span>
          </div>
        ))}
      </div>
      <div className="traq-message-footer flex gap-1 justify-between mt-1">
        <a href={`https://q.trap.jp/messages/${messageId}`} className="font-medium hover:underline">
          traQで開く
        </a>
        <span>#{channel}</span>
      </div>
    </div>
  );
};

type QuotedMessageProps = { messageId: string; markdownIt: traQMarkdownIt };

const QuotedMessage: FC<QuotedMessageProps> = ({ messageId, markdownIt }) => {
  const { getUserFromId } = useUsers();
  const { getChannelName } = useChannels();
  const { message } = useMessage(messageId);
  if (message === undefined) {
    return <Skeleton h={12} />;
  }

  const user = getUserFromId(message.userId);
  if (user === undefined) {
    return <Skeleton h={12} />;
  }

  const channel = getChannelName(message.channelId);

  const markdown = markdownIt.render(message.content);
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

const TraqMessageSkeleton: FC = () => {
  return (
    <div className="traq-message-card p-4 rounded-md flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex gap-1 items-center">
          <div>
            <Skeleton w={24} h={24} circle />
          </div>
          <Skeleton h={16} w="50%" radius="sm" />
        </div>
        <div className="flex flex-col gap-1 min-w-0 flex-1">
          <Skeleton h={12} mb={4} radius="md" />
          <Skeleton h={12} mb={4} radius="md" />
          <Skeleton h={12} radius="md" width="70%" />
        </div>
      </div>
      <span className="font-medium hover:underline">traQで開く</span>
    </div>
  );
};

type UrlRichPreviewProps = { url: string };

const UrlRichPreview: FC<UrlRichPreviewProps> = ({ url }) => {
  const data = useOpenGraph(url);

  if (data.status === 'loading') return <Skeleton h={64} w={384} className="mb-2" />;
  if (data.status === 'error') return null;

  const og = data.data;

  return (
    <a
      href={url}
      className="traq-message-preview rounded-md flex flex-col gap-2 mb-4 transition-all duration-200 max-w-96"
    >
      {og.type === 'article' && og.image && (
        <div className="flex justify-center">
          <img src={og.image} alt="" />
        </div>
      )}
      <div className="flex items-center">
        {og.type === 'summary' && og.image && <div className="border-r max-w-24">{<img src={og.image} alt="" />}</div>}
        <div className="px-4 py-2">
          <Text fz="sm" className="font-semibold">
            {og.title}
          </Text>
          <Text fz="sm" lineClamp={og.type === 'summary' ? 3 : 2}>
            {og.description}
          </Text>
          <Text fz="xs" c="dimmed">
            {og.origin}
          </Text>
        </div>
      </div>
    </a>
  );
};
