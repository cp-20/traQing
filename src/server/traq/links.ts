import type { Ogp } from 'traq-bot-ts';
import type { LinkView } from '@/shared/types';
import { Cache } from '../cache';
import { traq } from './client';

const successTtl = 24 * 60 * 60;
const failureTtl = 10 * 60;

type OpenGraph = Omit<LinkView, 'url'>;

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

export const parseXPost = (href: string): { id: string; user?: string } | undefined => {
  const url = new URL(href);
  const match = xHosts.has(url.hostname) && url.pathname.match(/^\/(?:i\/web|(\w+))\/status\/(\d+)/);
  if (!match || !match[2]) return undefined;
  return { id: match[2], user: match[1] === 'i' ? undefined : match[1] };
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
    video: data.html?.match(/ src="(https:\/\/www\.youtube\.com\/embed\/[^"]+)"/)?.[1]?.replaceAll('&amp;', '&'),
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

const cache = new Cache<OpenGraph | null>({ ttl: successTtl, maxEntries: 5000 });
const failedUntil = new Map<string, number>();

const load = async (url: URL, href: string, token: string): Promise<OpenGraph | null> => {
  const fetched = await ignoreError('traQ', traq.ogp(token, href).then(fromTraq));
  const post = parseXPost(href);
  if (post && !fetched) {
    return ignoreError('X', fetchXPost(`https://x.com/${post.user ?? 'i'}/status/${post.id}`));
  }
  if (!isYouTubeVideo(url) || isComplete(fetched)) return fetched;
  // 「YouTube」のようなタイトルだけの結果は、内容が分からないので使わない。
  return (await ignoreError('YouTube', fetchYouTube(url))) ?? (fetched?.image ? fetched : null);
};

// ページ自体には直接アクセスせず、traQが7日間保存しているOGPを使い、足りない分だけoEmbedで補う。
// BotはOGPのAPIを使えないため、閲覧者のトークンで取得する。
export const getLink = async (href: string, token: string): Promise<LinkView | null> => {
  const url = new URL(href);
  url.hash = '';
  if (Date.now() < (failedUntil.get(url.href) ?? 0)) return null;
  const og = await cache.get(url.href, () => load(url, href, token));
  if (og) return { url: href, ...og };
  // 取得できなかった結果は短い間だけ覚え、あとで取り直す。
  cache.delete(url.href);
  if (failedUntil.size > 5000) failedUntil.clear();
  failedUntil.set(url.href, Date.now() + failureTtl * 1000);
  return null;
};
