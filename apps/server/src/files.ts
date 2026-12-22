import { memorizeWithKey } from '@/cache';
import { api, machineToken } from '@/traQ/api';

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
  const headers = new Headers({ Authorization: `Bearer ${machineToken}`, 'Accept-Encoding': 'identity' });
  for (const name of requestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const res = await fetch(`${api.baseUrl}${path}`, { headers, signal: request.signal });
  const result = new Headers({ 'X-Content-Type-Options': 'nosniff' });
  for (const name of responseHeaders) {
    const value = res.headers.get(name);
    if (value !== null) result.set(name, value);
  }
  // 直接開いたときに、投稿されたHTMLやSVGをtraQingのオリジンで実行させない。
  if (!result.has('Content-Disposition')) result.set('Content-Disposition', 'attachment');
  if (res.ok || res.status === 304) {
    result.set('Cache-Control', 'private, max-age=31536000');
    return new Response(res.body, { status: res.status, headers: result });
  }
  await res.body?.cancel();
  if (res.status !== 416) return new Response(null, { status: res.status < 500 ? res.status : 502 });
  result.delete('Content-Length');
  return new Response(null, { status: 416, headers: result });
};

export const proxyFile = (fileId: string, request: Request) => proxy(`/files/${fileId}`, request);
export const proxyThumbnail = (fileId: string, type: 'image' | 'waveform', request: Request) =>
  proxy(`/files/${fileId}/thumbnail?type=${type}`, request);

// 削除されたファイルと閲覧できないファイルはnullにする。
export const getFileMeta = memorizeWithKey(
  3600,
  'fileMeta',
  async (fileId: string) => {
    try {
      const { data } = await api.files.getFileMeta(fileId);
      const { id, name, mime, size, isAnimatedImage, thumbnails, createdAt, channelId, uploaderId } = data;
      return { id, name, mime, size, isAnimatedImage, thumbnails, createdAt, channelId, uploaderId };
    } catch (error) {
      // traq-bot-tsは2xx以外の応答をそのまま投げる。
      if (error instanceof Response && (error.status === 403 || error.status === 404)) return null;
      throw error;
    }
  },
  5000,
);
