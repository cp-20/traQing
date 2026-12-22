import { expect, test } from 'bun:test';
import { formatFileSize, groupFiles, parseXPost } from '../src/components/messages/file';
import type { FileMeta } from '../src/hooks/useServerData';

const file = (name: string, mime: string, thumbnail = false): FileMeta => ({
  id: name,
  name,
  mime,
  size: 1,
  isAnimatedImage: false,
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
