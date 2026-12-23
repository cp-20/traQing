import { describe, expect, test } from 'bun:test';
import { applyWheel, initialView, panBy, zoomBy } from '@/client/message/image-view';
import type { FileInfo } from '@/server/traq/client';
import type { Directory } from '@/server/traq/directory';
import { parseSvgSize, toFileView } from '@/server/traq/files';
import { parseXPost } from '@/server/traq/links';

const names = { users: new Map(), channels: new Map(), icons: new Map() } as unknown as Directory;
const file = (mime: string, thumbnail?: 'image' | 'waveform') =>
  toFileView(
    {
      id: 'id',
      name: 'name',
      mime,
      size: 1,
      createdAt: '2026-01-01T00:00:00Z',
      isAnimatedImage: false,
      thumbnails: thumbnail ? [{ type: thumbnail, mime: 'image/png', width: 10, height: 20 }] : [],
    } as unknown as FileInfo,
    names,
  );

describe('添付ファイルの種類', () => {
  test.each([
    ['image/png', 'image', 'image'],
    // サムネイルを作れない形式の画像は、ブラウザでも表示できないことがある。
    ['image/heic', undefined, 'file'],
    ['image/svg+xml', undefined, 'image'],
    ['video/mp4', 'image', 'video'],
    ['audio/wav', 'waveform', 'audio'],
    ['application/pdf', undefined, 'pdf'],
    ['application/vnd.ms-powerpoint', undefined, 'slide'],
    ['text/html', undefined, 'file'],
  ] as const)('%s (サムネイル: %p) は %s', (mime, thumbnail, type) => {
    expect(file(mime, thumbnail).type).toBe(type);
  });

  test('画像の寸法と、消えた投稿者を扱える', () => {
    expect(file('image/png', 'image')).toMatchObject({
      thumbnail: { width: 10, height: 20 },
      waveform: null,
      uploader: null,
    });
  });
});

describe('Xのポストのリンク', () => {
  test.each([
    ['https://x.com/trapcctv/status/123', { id: '123', user: 'trapcctv' }],
    ['https://twitter.com/trapcctv/status/123?s=20', { id: '123', user: 'trapcctv' }],
    ['https://x.com/i/web/status/123', { id: '123', user: undefined }],
    ['https://x.com/i/status/123', { id: '123', user: undefined }],
  ])('%s', (url, expected) => {
    expect(parseXPost(url)).toEqual(expected);
  });
  test.each(['https://x.com/trapcctv', 'https://example.com/a/status/123', 'https://x.com.evil.example/a/status/1'])(
    '%s はポストではない',
    (url) => {
      expect(parseXPost(url)).toBeUndefined();
    },
  );
});

describe('画像の拡大表示', () => {
  const size = { width: 400, height: 200 };
  const wheel = (init: Partial<WheelEvent>) => ({
    deltaX: 0,
    deltaY: 0,
    deltaMode: 0,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    ...init,
  });

  test('カーソルの下にある点を動かさずに拡大する', () => {
    const cursor = { x: 50, y: -20 };
    const next = zoomBy(initialView, 2, cursor, cursor, size);
    expect(next).toMatchObject({ zoom: 2, center: { x: -50, y: 20 } });
  });

  test('元の大きさより小さくせず、画像を見失わない', () => {
    expect(zoomBy(initialView, 0.1, { x: 0, y: 0 }, { x: 0, y: 0 }, size).zoom).toBe(1);
    expect(panBy(initialView, 10_000, -10_000, size).center).toEqual({ x: 200, y: -100 });
  });

  test('ホイールは、Ctrlで拡大、Altで回転、それ以外で移動', () => {
    const center = { x: 0, y: 0 };
    expect(applyWheel(initialView, wheel({ deltaY: -100, ctrlKey: true }), center, size).zoom).toBeGreaterThan(2);
    expect(applyWheel(initialView, wheel({ deltaY: 1, altKey: true }), center, size).rotate).toBe(5);
    expect(applyWheel(initialView, wheel({ deltaY: 100 }), center, size).center.y).toBe(-50);
    // 行単位で届くブラウザでも、同じくらい動く。
    expect(applyWheel(initialView, wheel({ deltaY: 3, deltaMode: 1 }), center, size).center.y).toBe(-15);
  });
});

test('SVGの寸法は、最初の要素から読む', () => {
  expect(
    parseSvgSize('<?xml version="1.0"?>\n<svg width="320px" height="480" viewBox="0 0 10 10"><rect width="5"/></svg>'),
  ).toEqual({
    width: 320,
    height: 480,
  });
  // 単位が%などのときは、viewBoxの縦横比を使う。
  expect(parseSvgSize("<svg width='100%' height='100%' viewBox='0,0, 30 20'>")).toEqual({ width: 30, height: 20 });
  expect(parseSvgSize('<svg stroke-width="3" xmlns="http://www.w3.org/2000/svg">')).toBeNull();
  expect(parseSvgSize('<html>')).toBeNull();
});
