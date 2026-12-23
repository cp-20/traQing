import { promisify } from 'node:util';
import { brotliCompress, constants } from 'node:zlib';

export type Encoding = 'zstd' | 'br' | 'gzip';

// 既定の順番は、その場で圧縮するときの、圧縮率と速さの釣り合いがよい順。
export const pickEncoding = (
  request: Request,
  order: readonly Encoding[] = ['zstd', 'br', 'gzip'],
): Encoding | undefined => {
  const accepted = new Set(
    (request.headers.get('Accept-Encoding') ?? '')
      .split(',')
      .filter((item) => !/;\s*q=0(\.0*)?\s*$/.test(item))
      .map((item) => item.split(';')[0]?.trim()),
  );
  return order.find((encoding) => accepted.has(encoding));
};

const brotli = promisify(brotliCompress);

const compress = async (body: Uint8Array<ArrayBuffer>, encoding: Encoding): Promise<Uint8Array<ArrayBuffer>> => {
  if (encoding === 'zstd') return new Uint8Array(await Bun.zstdCompress(body, { level: 6 }));
  if (encoding === 'br') return new Uint8Array(await brotli(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }));
  return Bun.gzipSync(body, { level: 6 });
};

const encoder = new TextEncoder();

export const respond = async (request: Request, body: string, init: { status?: number; headers: HeadersInit }) => {
  const headers = new Headers(init.headers);
  headers.append('Vary', 'Accept-Encoding');
  const bytes = encoder.encode(body);
  // 小さな応答は、圧縮しても1パケットに収まることに変わりがない。
  const encoding = bytes.length > 1000 ? pickEncoding(request) : undefined;
  if (encoding) headers.set('Content-Encoding', encoding);
  return new Response(encoding ? await compress(bytes, encoding) : bytes, { status: init.status, headers });
};

// 内容が変わっていなければ304を返す。
export const json = async (request: Request, value: unknown, extra: Record<string, string> = {}) => {
  const body = JSON.stringify(value);
  const etag = `W/"${Bun.hash(body).toString(36)}"`;
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'private, no-cache',
    ETag: etag,
    ...extra,
  };
  if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
  return respond(request, body, { headers });
};

export const failure = (status: number, message: string) =>
  Response.json({ message }, { status, headers: { 'Cache-Control': 'no-store' } });
