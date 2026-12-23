import { describe, expect, test } from 'bun:test';
import { safePath } from '@/server/http/auth';
import { InvalidParam, parseFields, parseParams, rawFields } from '@/server/http/params';
import { json, pickEncoding, respond } from '@/server/http/respond';

const request = (headers: Record<string, string> = {}) => new Request('http://localhost/', { headers });

describe('ログインのあとの戻り先', () => {
  test.each(['/', '/users/alice?period=7d&bots=1', '/channels/%E9%9B%91%E8%AB%87', '/a#b'])('%s へ戻る', (path) => {
    expect(safePath(path)).toBe(path);
  });
  test.each([
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/\n//evil.example',
    'https://evil.example',
    'javascript:alert(1)',
    'users',
    '',
    null,
    undefined,
  ])('%p のように別のサイトになるものは、ホームに置き換える', (path) => {
    expect(new URL(safePath(path), 'https://traqing.example').origin).toBe('https://traqing.example');
    expect(safePath(path)).toBe('/');
  });
});

describe('引数の検証', () => {
  const parse = (name: Parameters<typeof parseParams>[0], query: string) =>
    parseParams(name, new URLSearchParams(query));

  test('正しい引数を型に合わせて読み取る', () => {
    expect(parse('ranking', 'kind=poster&period=30d&bots=1&limit=10&line=1')).toMatchObject({
      kind: 'poster',
      period: '30d',
      bots: true,
      limit: 10,
      line: true,
      user: undefined,
    });
  });

  test.each([
    ['ranking', 'kind=unknown&period=30d'],
    ['ranking', 'kind=poster&period=30d&limit=0'],
    ['ranking', 'kind=poster&period=30d&limit=101'],
    ['ranking', 'kind=poster&period=30d&limit=1.5'],
    ['ranking', 'kind=poster&period=30d&bots=maybe'],
    ['message', "id=' OR 1=1"],
    ['link', 'url=file:///etc/passwd'],
    ['link', 'url=javascript:alert(1)'],
    ['search', ''],
    ['search', `q=${'a'.repeat(2001)}`],
    ['recap', 'user=alice&year=20x6'],
  ] as const)('%s に %s を渡すと、問い合わせる前に断る', (name, query) => {
    expect(() => parse(name, query)).toThrow(InvalidParam);
  });

  test('外部向けのAPIは、1.xの引数をそのまま受け取る', () => {
    const query =
      'after=2026-01-01T00:00:00%2B09:00&isBot=false&groupBy=user&orderBy=target&order=asc&limit=5&offset=10';
    expect(parseFields(rawFields, new URLSearchParams(query))).toMatchObject({
      after: '2025-12-31T15:00:00.000Z',
      isBot: false,
      groupBy: 'user',
      orderBy: 'target',
      order: 'asc',
      limit: 5,
      offset: 10,
    });
  });
});

describe('応答', () => {
  test('相手が受け取れる中で、最もよく縮む形式を選ぶ', () => {
    const pick = (value?: string) => pickEncoding(request(value === undefined ? {} : { 'Accept-Encoding': value }));
    expect(pick('gzip, deflate, br, zstd')).toBe('zstd');
    expect(pick('gzip, br;q=0.9')).toBe('br');
    expect(pick('gzip, br;q=0')).toBe('gzip');
    expect(pick('identity')).toBeUndefined();
    expect(pick()).toBeUndefined();
    expect(pickEncoding(request({ 'Accept-Encoding': 'gzip, br, zstd' }), ['br', 'gzip'])).toBe('br');
  });

  test('圧縮しても、元の内容に戻せる', async () => {
    const body = JSON.stringify(Array.from({ length: 500 }, (_, index) => `投稿${index}`));
    const get = async (encoding: string) => {
      const response = await respond(request({ 'Accept-Encoding': encoding }), body, { headers: {} });
      return {
        encoding: response.headers.get('Content-Encoding'),
        bytes: new Uint8Array(await response.arrayBuffer()),
      };
    };
    const [zstd, gzip, plain] = await Promise.all([get('zstd'), get('gzip'), get('identity')]);
    expect([zstd.encoding, gzip.encoding, plain.encoding]).toEqual(['zstd', 'gzip', null]);
    expect(new TextDecoder().decode(await Bun.zstdDecompress(zstd.bytes))).toBe(body);
    expect(new TextDecoder().decode(Bun.gunzipSync(gzip.bytes))).toBe(body);
    expect(new TextDecoder().decode(plain.bytes)).toBe(body);
    expect(zstd.bytes.length).toBeLessThan(plain.bytes.length / 2);
  });

  test('内容が変わっていなければ304を返す', async () => {
    const first = await json(request(), { a: 1 });
    const etag = first.headers.get('ETag') ?? '';
    expect((await json(request({ 'If-None-Match': etag }), { a: 1 })).status).toBe(304);
    expect((await json(request({ 'If-None-Match': etag }), { a: 2 })).status).toBe(200);
  });
});
