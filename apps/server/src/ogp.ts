import type { Ogp } from 'traq-bot-ts';
import { TTLCache } from '@/cache';
import { api } from '@/traQ/api';

export type OpenGraph = {
  type: string;
  title: string;
  description?: string;
  image?: string;
  video?: string;
};

const successTtl = 24 * 60 * 60;
const failureTtl = 10 * 60;

const youtubeHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);

const isYouTubeVideo = (url: URL) => {
  if (url.hostname === 'youtu.be') return url.pathname.length > 1;
  if (!youtubeHosts.has(url.hostname)) return false;
  return (url.pathname === '/watch' && url.searchParams.has('v')) || /^\/(shorts|live)\/./.test(url.pathname);
};

// 本家と同じく、httpsの画像と動画だけを使う。
const httpsUrl = (url?: string | null) => (url?.startsWith('https://') ? url : undefined);
const mediaUrl = (media?: { url: string; secureUrl: string | null }) => httpsUrl(media?.secureUrl ?? media?.url);

const fromTraq = (ogp: Ogp): OpenGraph | null =>
  ogp.title
    ? {
        type: ogp.type,
        title: ogp.title,
        description: ogp.description || undefined,
        image: mediaUrl(ogp.images[0]),
        video: mediaUrl(ogp.videos[0]),
      }
    : null;

// traQが動画ページの代わりに同意画面などを取得すると、画像や動画のURLが欠ける。
const isComplete = (og: OpenGraph | null) => !!og?.image && !!og.video;

const xHosts = new Set(['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);

const xPostUrl = (url: URL) => {
  const match = xHosts.has(url.hostname) && url.pathname.match(/^\/(?:i\/web|(\w+))\/status\/(\d+)/);
  return match ? `https://x.com/${match[1] ?? 'i'}/status/${match[2]}` : undefined;
};

type OEmbed = { title?: string; author_name?: string; author_url?: string; thumbnail_url?: string; html?: string };

const blockedUntil = new Map<string, number>();

// 制限を受けたら、指定された時間が過ぎるまで同じサービスには問い合わせない。
const fetchOEmbed = async (endpoint: string, params: Record<string, string>): Promise<OEmbed | null> => {
  if (Date.now() < (blockedUntil.get(endpoint) ?? 0)) return null;
  const res = await fetch(`${endpoint}?${new URLSearchParams(params)}`, {
    headers: { 'User-Agent': 'traQing (+https://github.com/cp-20/traQing)' },
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 429) {
    const seconds = Number(res.headers.get('Retry-After')) || failureTtl;
    blockedUntil.set(endpoint, Date.now() + seconds * 1000);
  }
  return res.ok ? ((await res.json()) as OEmbed) : null;
};

const fetchYouTube = async (url: URL): Promise<OpenGraph | null> => {
  const data = await fetchOEmbed('https://www.youtube.com/oembed', { format: 'json', url: url.href });
  if (!data?.title) return null;
  return {
    type: 'video.other',
    title: data.title,
    description: data.author_name,
    image: httpsUrl(data.thumbnail_url),
    video: data.html?.match(/ src="(https:\/\/www\.youtube\.com\/embed\/[^"]+)"/)?.[1].replaceAll('&amp;', '&'),
  };
};

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—' };
const htmlToText = (html: string) =>
  html
    .replace(/<br\s*\/?>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (raw, decimal, hex, name) => {
      if (name) return entities[name] ?? raw;
      return String.fromCodePoint(decimal ? Number(decimal) : Number.parseInt(hex, 16));
    })
    .trim();

const fetchXPost = async (url: string): Promise<OpenGraph | null> => {
  const data = await fetchOEmbed('https://publish.x.com/oembed', { url, omit_script: '1', dnt: '1' });
  if (!data?.author_name) return null;
  const user = data.author_url?.split('/').pop();
  const text = data.html?.match(/<p[^>]*>(.*?)<\/p>/s)?.[1];
  return {
    type: 'article',
    title: user ? `${data.author_name} (@${user})` : data.author_name,
    description: (text && htmlToText(text)) || undefined,
  };
};

const ignoreError = async <T>(name: string, request: Promise<T>) => {
  try {
    return await request;
  } catch (error) {
    console.warn(`Failed to fetch Open Graph from ${name}`, error instanceof Response ? error.status : error);
    return null;
  }
};

const cache = new TTLCache<string, OpenGraph | null>((og) => (og ? successTtl : failureTtl), 5000);

// ページ自体には直接アクセスせず、traQが7日間保存しているOGPを使い、足りない分だけoEmbedで補う。
// BotはOGPのAPIを使えないため、閲覧者のトークンで取得する。
export const getOpenGraph = (href: string, token: string) => {
  const url = new URL(href);
  url.hash = '';
  return cache.get(url.href, async (stale) => {
    const fetched = await ignoreError(
      'traQ',
      api.ogp
        .getOgp({ url: href }, { headers: { Authorization: `Bearer ${token}` } })
        .then(({ data }) => fromTraq(data)),
    );
    const post = xPostUrl(url);
    if (post && !fetched) return (await ignoreError('X', fetchXPost(post))) ?? stale ?? null;
    if (!isYouTubeVideo(url)) return fetched ?? stale ?? null;
    if (isComplete(fetched)) return fetched;
    // 「YouTube」のようなタイトルだけの結果は、内容が分からないので使わない。
    return (await ignoreError('YouTube', fetchYouTube(url))) ?? stale ?? (fetched?.image ? fetched : null);
  });
};
