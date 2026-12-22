import { expect, test } from 'bun:test';
import { formatFileSize, formatTime, groupFiles, parseXPost, waveformUrl } from '../src/components/messages/file';
import { applyWheel, initialView, panBy, zoomBy } from '../src/components/messages/imageView';
import type { FileMeta } from '../src/hooks/useServerData';

const file = (name: string, mime: string, thumbnail = false): FileMeta => ({
  id: name,
  name,
  mime,
  size: 1,
  isAnimatedImage: false,
  createdAt: '2026-01-01T00:00:00Z',
  channelId: null,
  uploaderId: null,
  thumbnails: thumbnail ? [{ type: 'image', mime: 'image/png', width: 1, height: 1 } as FileMeta['thumbnails'][0]] : [],
});

test('添付を本家と同じ画像・動画・音声・その他に分ける', () => {
  const groups = groupFiles([
    file('doc.pdf', 'application/pdf', true),
    file('movie.mp4', 'video/mp4'),
    file('photo.png', 'image/png', true),
    file('icon.svg', 'image/svg+xml'),
    file('raw.tiff', 'image/tiff'),
    file('song.mp3', 'audio/mpeg'),
  ]);
  const names = Object.fromEntries(Object.entries(groups).map(([key, files]) => [key, files.map((f) => f.name)]));
  expect(names).toEqual({
    images: ['photo.png', 'icon.svg'],
    videos: ['movie.mp4'],
    audios: ['song.mp3'],
    files: ['doc.pdf', 'raw.tiff'],
  });
});

test('ファイルサイズを本家と同じ単位で表す', () => {
  expect([0, 999, 1000, 12_345_678, 5e12].map(formatFileSize)).toEqual(['0B', '999B', '1KB', '12.35MB', '5000GB']);
});

test('Xのポストだけを公式の埋め込みの対象にする', () => {
  expect(parseXPost('https://x.com/jack/status/20?s=20')).toEqual({ id: '20', user: 'jack' });
  expect(parseXPost('https://twitter.com/i/web/status/20')).toEqual({ id: '20', user: undefined });
  expect(parseXPost('https://x.com/i/status/20')).toEqual({ id: '20', user: undefined });
  expect(parseXPost('https://x.com/jack')).toBeUndefined();
  expect(parseXPost('https://example.com/jack/status/20')).toBeUndefined();
});

test('再生時間を分と秒で表す', () => {
  expect([0, 9.9, 60, 3725].map(formatTime)).toEqual(['0:00', '0:09', '1:00', '62:05']);
});

test('波形がある音声だけ、寸法を付けたURLを返す', () => {
  const audio = file('a', 'audio/mpeg');
  expect(waveformUrl(audio)).toBeUndefined();
  const thumbnail = { type: 'waveform', mime: 'image/svg+xml', width: 1280, height: 540 } as FileMeta['thumbnails'][0];
  expect(waveformUrl({ ...audio, thumbnails: [thumbnail] })).toBe(
    '/api/files/a/thumbnail?type=waveform#svgView(viewBox(0,0,1280,540);preserveAspectRatio(none))',
  );
});

test('画像はカーソルの下の点を動かさずに拡大し、画面外へ出しきらない', () => {
  const size = { width: 400, height: 200 };
  const cursor = { x: 100, y: 50 };
  const zoomed = zoomBy(initialView, 2, cursor, cursor, size);
  expect(zoomed).toEqual({ center: { x: -100, y: -50 }, zoom: 2, rotate: 0 });
  // 等倍より小さくはならず、元の位置に戻る。
  expect(zoomBy(zoomed, 0.1, cursor, cursor, size)).toEqual(initialView);
  expect(panBy(initialView, 999, -999, size).center).toEqual({ x: 200, y: -100 });
});

test('ホイールは移動、Ctrlで拡大、Altで回転にする', () => {
  const size = { width: 400, height: 200 };
  const wheel = { deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false, altKey: false, metaKey: false };
  const center = { x: 0, y: 0 };
  expect(applyWheel(initialView, wheel, center, size).center.y).toBe(-50);
  expect(applyWheel(initialView, { ...wheel, deltaY: -100, ctrlKey: true }, center, size).zoom).toBeCloseTo(Math.E);
  expect(applyWheel(initialView, { ...wheel, altKey: true }, center, size).rotate).toBe(5);
});
