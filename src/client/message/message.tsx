import type { ComponentChildren, TargetedMouseEvent } from 'preact';
import { formatCount } from '@/shared/format';
import { formatDateTime } from '@/shared/time';
import type { ChannelRef, MessageView, StampRef, UserRef } from '@/shared/types';
import { useApp, useHref } from '../lib/app-context';
import { channelPath, stampPath, userPath } from '../lib/paths';
import { Icon } from '../ui/icon';
import { Avatar, Stamp } from '../ui/image';
import { ShortenedPath } from '../ui/path';
import { Rank } from '../ui/ranking';
import { MessageFiles, MessageFileSummary } from './files';
import { Clip } from './clip';
import { LinkCard } from './link-card';

const onClick = ({ target, currentTarget }: TargetedMouseEvent<HTMLElement>) => {
  if (!(target instanceof Element) || target.closest('a')) return;
  const spoiler = target.closest('.spoiler');
  if (spoiler) spoiler.toggleAttribute('shown');
  // 横にスクロールできるものは自分で操作を受けるので、カードのリンクへは手で渡す。
  else if (target.closest('table, pre, .katex-display') && getSelection()?.isCollapsed !== false) {
    currentTarget.closest('.post')?.querySelector<HTMLElement>('.post-link')?.click();
  }
};

// HTMLはサーバーがtraQと同じパーサーで作る。投稿に書かれたタグは、そこですべてエスケープされている。
const Markdown = ({ message }: { message: MessageView }) => {
  if (!message.html) return null;
  return <div class="markdown-body" onClick={onClick} dangerouslySetInnerHTML={{ __html: message.html }} />;
};

const UserLink = ({ user, children }: { user: UserRef | null; children: ComponentChildren }) => {
  const href = useHref();
  return user ? <a href={href(userPath(user.name))}>{children}</a> : <span>{children}</span>;
};

const ChannelName = ({ channel }: { channel: ChannelRef | null }) =>
  channel ? <ShortenedPath {...channel} /> : <span>不明なチャンネル</span>;

const DisplayName = ({ author }: { author: UserRef | null }) => (
  <bdi class="message-display-name">{author?.displayName ?? '不明なユーザー'}</bdi>
);

const BotBadge = ({ author }: { author: UserRef | null }) => author?.bot && <span class="badge">BOT</span>;

const Time = ({ at }: { at: number }) => <time dateTime={new Date(at).toISOString()}>{formatDateTime(at)}</time>;

const Quotes = ({ quotes }: { quotes: MessageView['quotes'] }) =>
  quotes.map((quote) =>
    quote.state === 'loaded' ? (
      <LoadedQuote key={quote.id} message={quote.message} />
    ) : (
      <div key={quote.id} class="quote quote-missing">
        表示できない投稿
      </div>
    ),
  );

// 引用の中は読むだけにする。押したときに開くのは、カードの投稿だけにする。
const LoadedQuote = ({ message }: { message: MessageView }) => (
  <div class="quote">
    <Avatar user={message.author} size={24} />
    <div class="quote-header">
      <DisplayName author={message.author} />
      <BotBadge author={message.author} />
    </div>
    <div class="quote-contents">
      <Markdown message={message} />
      <MessageFileSummary files={message.files} />
      <Quotes quotes={message.quotes} />
    </div>
    <div class="quote-footer">
      <Time at={message.createdAt} />
      <ChannelName channel={message.channel} />
    </div>
  </div>
);

// 1行に入りきらない分は隠れる。
const shownStamps = 9;

const Stamps = ({ stamps }: { stamps: MessageView['stamps'] }) => {
  const href = useHref();
  const known = stamps.filter(({ stamp }) => stamp).sort((a, b) => b.count - a.count);
  return (
    <div class="message-stamps">
      {known.slice(0, shownStamps).map(
        ({ id, stamp, count }) =>
          stamp && (
            <a key={id} href={href(stampPath(stamp.name))} title={`:${stamp.name}:`}>
              <Stamp stamp={stamp} size={20} />
              {formatCount(count)}
            </a>
          ),
      )}
    </div>
  );
};

type Props = {
  message: MessageView;
  rank: number;
  // ついたスタンプの数。stampを渡したときは、そのスタンプだけの数。
  count: number;
  stamp?: StampRef;
};

// 投稿の中身は本家 (traQ_S-UI) と同じ見た目にし、高さは中身に合わせる。全体を押すとtraQで開く。
export const Post = ({ message, rank, count, stamp }: Props) => {
  const { traqOrigin, location } = useApp();
  const time = message.editedAt ?? message.createdAt;
  // そのチャンネルの画面では、どのカードも同じ名前になるので省く。
  const elsewhere = !message.channel || decodeURI(location.pathname) !== decodeURI(channelPath(message.channel.path));
  const media = message.files.some(({ type }) => type === 'image' || type === 'video');
  return (
    <article class="post">
      <span class="post-author">
        <Avatar user={message.author} size={40} />
        <Rank value={rank} />
      </span>
      <div class="post-header">
        <span class="post-name">
          <UserLink user={message.author}>
            <DisplayName author={message.author} />
          </UserLink>
          <BotBadge author={message.author} />
        </span>
        <a
          class="post-link"
          href={`${traqOrigin}/messages/${message.id}`}
          target="_blank"
          rel="noopener"
          title={message.editedAt ? `${formatDateTime(message.createdAt)} に投稿` : undefined}
        >
          <span class="sr-only">traQで開く</span>
          <Time at={time} />
          {message.editedAt && <Icon name="pencil" size={14} />}
          {elsewhere && message.channel ? (
            <ShortenedPath {...message.channel}>
              <Icon name="external" size={14} />
            </ShortenedPath>
          ) : (
            <Icon name="external" size={14} />
          )}
        </a>
      </div>
      <span class="post-count" title={stamp ? `:${stamp.name}:` : 'スタンプの合計'}>
        {stamp ? <Stamp stamp={stamp} size={20} /> : <Icon name="smile" size={18} />}
        <strong class="text">{formatCount(count)}</strong>
      </span>
      <div class="post-body" data-media={media || undefined}>
        {(message.html || message.quotes.length > 0) && (
          <Clip>
            <Markdown message={message} />
            <Quotes quotes={message.quotes} />
          </Clip>
        )}
        <MessageFiles files={message.files} />
        {!media && message.embeds.slice(0, 1).map((embed) => <LinkCard key={embed.url} embed={embed} />)}
      </div>
      <Stamps stamps={message.stamps} />
    </article>
  );
};

export const PostSkeleton = () => (
  <div class="post" aria-hidden="true">
    <span class="bone icon" style={{ width: 40, height: 40 }} />
    <div class="post-header">
      <span class="bone" style={{ width: 120, height: 14 }} />
    </div>
    <div class="post-body">
      <span class="bone" style={{ width: '90%', height: 14 }} />
      <span class="bone" style={{ width: '60%', height: 14 }} />
    </div>
    <span class="bone" style={{ width: 200, height: 24 }} />
  </div>
);
