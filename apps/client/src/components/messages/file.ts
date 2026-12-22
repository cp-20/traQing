import type { FileMeta } from '@/hooks/useServerData';

export const rawUrl = (id: string) => `/api/files/${id}`;
export const traqUrl = (id: string) => `https://q.trap.jp/files/${id}`;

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

export const waveformUrl = (meta: FileMeta) => {
  const waveform = meta.thumbnails.find((t) => t.type === 'waveform');
  if (!waveform) return;
  const url = `${rawUrl(meta.id)}/thumbnail?type=waveform`;
  const { width, height } = waveform;
  // WebKitでも、マスクにしたSVGを再生欄の幅に合わせて伸縮させる。
  return width && height ? `${url}#svgView(viewBox(0,0,${width},${height});preserveAspectRatio(none))` : url;
};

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

export const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

export const formatDate = (date: Date) => {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  const hour = date.getHours().toString().padStart(2, '0');
  const minute = date.getMinutes().toString().padStart(2, '0');
  return `${year}/${month}/${day} ${hour}:${minute}`;
};

const xHosts = new Set(['x.com', 'www.x.com', 'mobile.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);

export const parseXPost = (href: string) => {
  const url = new URL(href);
  if (!xHosts.has(url.hostname)) return;
  const match = url.pathname.match(/^\/(?:i\/web|(\w+))\/status\/(\d+)/);
  if (!match) return;
  return { id: match[2], user: match[1] === 'i' ? undefined : match[1] };
};
