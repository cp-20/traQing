import { Skeleton, useComputedColorScheme } from '@mantine/core';
import { IconPlayerPlayFilled } from '@tabler/icons-react';
import { type FC, useEffect, useRef, useState } from 'react';
import { type OpenGraph, useOpenGraphData } from '@/hooks/useServerData';
import { parseXPost } from './file';
import './UrlPreview.css';

type UrlProps = { url: string };

// 取得できなかったリンクは、本家と同じく本文のリンクだけにする。
export const UrlPreview: FC<UrlProps> = ({ url }) => {
  const { data: og, isLoading } = useOpenGraphData(url);
  if (og === undefined && isLoading) return <Skeleton h={104} maw={384} />;
  const post = parseXPost(url);
  if (post && !og?.image) return <XPost url={url} og={og} {...post} />;
  if (!og) return null;

  if (og.type.startsWith('video') && og.image && og.video) {
    return (
      <div className="traq-url-preview traq-url-video">
        <VideoEmbed image={og.image} video={og.video} title={og.title} />
        <a href={url} target="_blank" rel="noopener noreferrer" className="block p-4">
          <Description url={url} title={og.title} description={og.description} />
        </a>
      </div>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="traq-url-preview traq-url-website">
      {og.image && (
        <img src={og.image} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" draggable={false} />
      )}
      <div className="traq-url-description">
        <Description url={url} title={og.title} description={og.description} />
      </div>
    </a>
  );
};

const Description: FC<UrlProps & { title: string; description?: string }> = ({ url, title, description }) => (
  <>
    <div className="line-clamp-2 break-all font-bold mb-2" dir="auto">
      {title}
    </div>
    {description && (
      <div className="traq-url-secondary line-clamp-2 break-all text-sm mb-1" dir="auto">
        {description}
      </div>
    )}
    <div className="traq-url-secondary text-xs">{new URL(url).hostname}</div>
  </>
);

// クリックするまで外部のプレイヤーを読み込まない。
const VideoEmbed: FC<{ image: string; video: string; title: string }> = ({ image, video, title }) => {
  const [playing, setPlaying] = useState(false);
  if (playing) {
    return (
      <iframe
        src={video}
        title={title}
        className="traq-url-player"
        allow="fullscreen; autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
    );
  }
  return (
    <button type="button" className="traq-url-player" onClick={() => setPlaying(true)} aria-label={`${title}を再生`}>
      <img src={image} alt="" referrerPolicy="no-referrer" loading="lazy" decoding="async" />
      <span className="traq-url-play">
        <IconPlayerPlayFilled size={24} />
      </span>
    </button>
  );
};

const xEmbedOrigin = 'https://platform.twitter.com';

// サーバーからはポストの画像や動画を取得できないため、閲覧者が選んだときに公式の埋め込みを表示する。
const XPost: FC<UrlProps & { id: string; user?: string; og?: OpenGraph | null }> = ({ url, id, user, og }) => {
  const [shown, setShown] = useState(false);
  const [height, setHeight] = useState(240);
  const frame = useRef<HTMLIFrameElement>(null);
  const theme = useComputedColorScheme('light');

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
    return (
      <iframe
        ref={frame}
        src={`${xEmbedOrigin}/embed/Tweet.html?${new URLSearchParams({ id, theme, dnt: 'true', lang: 'ja' })}`}
        title="Xのポスト"
        className="traq-url-x"
        style={{ height }}
        allowFullScreen
      />
    );
  }
  return (
    <div className="traq-url-preview traq-url-video p-4">
      <a href={url} target="_blank" rel="noopener noreferrer" className="block">
        <Description
          url={url}
          title={og?.title ?? (user ? `@${user} さんのポスト` : 'Xのポスト')}
          description={og?.description}
        />
      </a>
      <button type="button" className="traq-url-show" onClick={() => setShown(true)}>
        ポストを表示
      </button>
    </div>
  );
};
