import type { FileMeta } from '@/hooks/useServerData';

export type FileType = 'image' | 'audio' | 'video' | 'pdf' | 'slide' | 'file';

const slideMimes = new Set([
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.sun.xml.impress',
  'application/vnd.apple.keynote',
]);

// 分類と並び順は本家 (traQ_S-UIのlib/basic/file.tsとuseFileMetaList.ts) に合わせる。
export const fileType = (mime: string): FileType => {
  const [kind] = mime.split('/');
  if (kind === 'image' || kind === 'audio' || kind === 'video') return kind;
  if (mime === 'application/pdf') return 'pdf';
  return slideMimes.has(mime) ? 'slide' : 'file';
};

export const imageThumbnail = (meta: FileMeta) => meta.thumbnails.find((t) => t.type === 'image');

export const groupFiles = (metas: FileMeta[]) => {
  const groups = { images: [], videos: [], audios: [], files: [] } as Record<
    'images' | 'videos' | 'audios' | 'files',
    FileMeta[]
  >;
  for (const meta of metas) {
    const type = fileType(meta.mime);
    if (type === 'video') groups.videos.push(meta);
    else if (type === 'audio') groups.audios.push(meta);
    else if (type === 'image' && (imageThumbnail(meta) || meta.mime === 'image/svg+xml')) groups.images.push(meta);
    else groups.files.push(meta);
  }
  return groups;
};

export const formatFileSize = (bytes: number) => {
  const exponent = bytes ? Math.min(3, Math.floor(Math.log10(bytes) / 3)) : 0;
  return `${Math.round((bytes / 1000 ** exponent) * 100) / 100}${['', 'K', 'M', 'G'][exponent]}B`;
};

const xHosts = new Set(['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);

export const parseXPost = (href: string) => {
  const url = new URL(href);
  if (!xHosts.has(url.hostname)) return;
  const match = url.pathname.match(/^\/(?:i\/web|(\w+))\/status\/(\d+)/);
  if (!match) return;
  return { id: match[2], user: match[1] === 'i' ? undefined : match[1] };
};
