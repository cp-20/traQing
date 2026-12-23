import { useEffect, useRef, useState } from 'preact/hooks';
import type { EmbedView, LinkView } from '@/shared/types';
import { useApp } from '../lib/app-context';
import { useQuery } from '../lib/query';
import { Icon } from '../ui/icon';

const external = { target: '_blank', rel: 'noopener noreferrer' };

const Description = ({ url, title, description }: { url: string; title: string; description?: string }) => (
  <>
    <strong dir="auto">{title}</strong>
    {description && <span dir="auto">{description}</span>}
    <small>{new URL(url).hostname}</small>
  </>
);

// 押されるまで、外部のプレイヤーを読み込まない。
const VideoLink = ({ url, og }: { url: string; og: LinkView & { image: string; video: string } }) => {
  const [playing, setPlaying] = useState(false);
  return (
    <div class="link-card link-video">
      {playing ? (
        <iframe
          src={og.video}
          title={og.title}
          class="link-player"
          allow="fullscreen; autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      ) : (
        <button type="button" class="link-player" onClick={() => setPlaying(true)} aria-label={`${og.title}を再生`}>
          <img src={og.image} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
          <span class="file-play">
            <Icon name="play" size={24} />
          </span>
        </button>
      )}
      <a href={url} {...external} class="link-text">
        <Description url={url} title={og.title} description={og.description} />
      </a>
    </div>
  );
};

const xEmbedOrigin = 'https://platform.twitter.com';

// ポストの画像や動画はサーバーから取得できないため、読む人が選んだときに公式の埋め込みを表示する。
const XPost = ({ url, id, user, og }: { url: string; id: string; user?: string; og: LinkView | null }) => {
  const [shown, setShown] = useState(false);
  const [height, setHeight] = useState(240);
  const frame = useRef<HTMLIFrameElement>(null);
  const { theme } = useApp();

  useEffect(() => {
    if (!shown) return;
    const resize = (event: MessageEvent) => {
      if (event.origin !== xEmbedOrigin || event.source !== frame.current?.contentWindow) return;
      const message = event.data?.['twttr.embed'];
      const next = message?.method === 'twttr.private.resize' && Number(message.params?.[0]?.height);
      if (next) setHeight(next);
    };
    window.addEventListener('message', resize);
    return () => window.removeEventListener('message', resize);
  }, [shown]);

  if (shown) {
    const dark = theme === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : theme === 'dark';
    const params = new URLSearchParams({ id, theme: dark ? 'dark' : 'light', dnt: 'true', lang: 'ja' });
    return (
      <iframe
        ref={frame}
        src={`${xEmbedOrigin}/embed/Tweet.html?${params}`}
        title="Xのポスト"
        class="link-x"
        style={{ height }}
        allowFullScreen
      />
    );
  }
  return (
    <div class="link-card link-video">
      <a href={url} {...external} class="link-text">
        <Description
          url={url}
          title={og?.title ?? (user ? `@${user} さんのポスト` : 'Xのポスト')}
          description={og?.description}
        />
      </a>
      <button type="button" class="link-show" onClick={() => setShown(true)}>
        ポストを表示
      </button>
    </div>
  );
};

const Website = ({ url, og }: { url: string; og: LinkView }) => (
  <a href={url} {...external} class="link-card link-website">
    {og.image && (
      <img src={og.image} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" draggable={false} />
    )}
    <span class="link-text">
      <Description url={url} title={og.title} description={og.description} />
    </span>
  </a>
);

export const LinkCard = ({ embed }: { embed: EmbedView }) => {
  const { url } = embed;
  // サーバーが時間内に取得できなかったものだけ、画面から取り直す。
  const late = useQuery('link', embed.pending ? { url } : null);
  const og = embed.og ?? late.data ?? null;
  if (embed.type === 'post' && !og?.image) return <XPost url={url} id={embed.id} user={embed.user} og={og} />;
  if (og?.type.startsWith('video') && og.image && og.video) {
    return <VideoLink url={url} og={{ ...og, image: og.image, video: og.video }} />;
  }
  if (og) return <Website url={url} og={og} />;
  // 取得できないと分かってから消すと下の内容が動くので、URLだけのカードとして残す。
  return embed.pending ? <Website url={url} og={{ url, type: 'website', title: url }} /> : null;
};
