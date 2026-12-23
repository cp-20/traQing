import type { FileView } from '@/shared/types';
import { Cache } from '../cache';
import { config } from '../config';
import { apiBase, type FileInfo, TraqError, traq } from './client';
import { channelRef as toChannelRef, type Directory } from './directory';

const requestHeaders = ['range', 'if-range', 'if-none-match', 'if-modified-since'];
const responseHeaders = [
  'content-type',
  'content-length',
  'content-range',
  'content-disposition',
  'accept-ranges',
  'etag',
  'last-modified',
];

// 動画のシークに必要なRangeを中継し、大きなファイルをメモリに溜めずに流す。
const proxy = async (path: string, request: Request) => {
  // 圧縮されると展開後の長さがcontent-lengthと食い違うため、無圧縮で受け取る。
  const headers = new Headers({ Authorization: `Bearer ${config.traqToken}`, 'Accept-Encoding': 'identity' });
  for (const name of requestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const res = await fetch(`${apiBase()}${path}`, { headers, signal: request.signal });
  const result = new Headers({ 'X-Content-Type-Options': 'nosniff' });
  for (const name of responseHeaders) {
    const value = res.headers.get(name);
    if (value !== null) result.set(name, value);
  }
  // 直接開いたときに、投稿されたHTMLやSVGをtraQingのオリジンで実行させない。
  if (!result.has('Content-Disposition')) result.set('Content-Disposition', 'attachment');
  if (res.ok || res.status === 304) {
    result.set('Cache-Control', 'private, max-age=31536000, immutable');
    return new Response(res.body, { status: res.status, headers: result });
  }
  await res.body?.cancel();
  if (res.status !== 416) return new Response(null, { status: res.status < 500 ? res.status : 502 });
  result.delete('Content-Length');
  return new Response(null, { status: 416, headers: result });
};

export const proxyFile = (id: string, request: Request) => proxy(`/files/${id}`, request);
export const proxyThumbnail = (id: string, type: 'image' | 'waveform', request: Request) =>
  proxy(`/files/${id}/thumbnail?type=${type}`, request);

const slideMimes = new Set([
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.sun.xml.impress',
  'application/vnd.apple.keynote',
]);

// 画像の枠を届く前に決めるため、最初の要素に書かれた寸法を読む。%で書かれたものは、縦横比だけを使う。
export const parseSvgSize = (text: string) => {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
  const valueOf = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(tag)?.[1]?.trim() ?? '';
  const [width = 0, height = 0] = ['width', 'height'].map((name) =>
    /^[\d.]+(px)?$/.test(valueOf(name)) ? Number.parseFloat(valueOf(name)) : 0,
  );
  if (width > 0 && height > 0) return { width, height };
  const [, , across = 0, down = 0] = valueOf('viewBox')
    .split(/[\s,]+/)
    .map(Number);
  return across > 0 && down > 0 ? { width: across, height: down } : null;
};

export type StoredFile = FileInfo & { vector?: FileView['vector'] };

// 分類は本家 (traQ_S-UIのlib/basic/file.tsとuseFileMetaList.ts) に合わせる。
export const toFileView = (meta: StoredFile, names: Directory): FileView => {
  const thumbnail = (type: string) => {
    const found = meta.thumbnails.find((item) => item.type === type);
    return found ? { width: found.width ?? 0, height: found.height ?? 0 } : null;
  };
  const [kind] = meta.mime.split('/');
  const image = thumbnail('image');
  const fileType = (): FileView['type'] => {
    if (kind === 'audio' || kind === 'video') return kind;
    if (kind === 'image' && (image || meta.mime === 'image/svg+xml')) return 'image';
    if (meta.mime === 'application/pdf') return 'pdf';
    return slideMimes.has(meta.mime) ? 'slide' : 'file';
  };
  return {
    id: meta.id,
    name: meta.name,
    size: meta.size,
    type: fileType(),
    animated: meta.isAnimatedImage,
    createdAt: Date.parse(meta.createdAt),
    thumbnail: image,
    vector: meta.vector ?? null,
    waveform: thumbnail('waveform'),
    uploader: names.users.get(meta.uploaderId ?? '') ?? null,
    uploaderIcon: names.icons.get(meta.uploaderId ?? '') ?? null,
    channel: toChannelRef(names.channels.get(meta.channelId ?? '')),
  };
};

const cache = new Cache<StoredFile | null>({ ttl: 3600, maxEntries: 10_000 });

// 削除されたファイルと、閲覧できないファイルはnullにする。
export const getFileInfo = (id: string) =>
  cache.get(id, async () => {
    try {
      const meta = await traq.fileMeta(id);
      if (meta.mime !== 'image/svg+xml') return meta;
      return { ...meta, vector: await traq.fileHead(id, 16_384).then(parseSvgSize, () => null) };
    } catch (error) {
      if (error instanceof TraqError && (error.status === 403 || error.status === 404)) return null;
      throw error;
    }
  });
