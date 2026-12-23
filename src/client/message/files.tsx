import type { TargetedMouseEvent } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatBytes } from '@/shared/format';
import type { FileView } from '@/shared/types';
import { useApp } from '../lib/app-context';
import { whenIdle } from '../lib/idle';
import { Icon, type IconName } from '../ui/icon';
import { AudioPlayer } from './audio-player';
import type { ImageViewer } from './image-viewer';
import { ratioOf, shownMedia, sizeOfMedia } from './columns';

export const rawUrl = (id: string) => `/api/files/${id}`;

const thumbnailUrl = (file: FileView) => (file.thumbnail ? `${rawUrl(file.id)}/thumbnail` : rawUrl(file.id));

// サムネイルのない画像はSVGで、画面を動かすのと同じスレッドで描かれる。細かいものは1枚で100ms以上止まる。
const isHeavy = (file: FileView) => !file.thumbnail && file.size > 300_000;

// ブラウザーの先読みは1,000px以上先まで届くので、重いものは見える直前まで読み込まない。
const Picture = ({ file }: { file: FileView }) => {
  const image = useRef<HTMLImageElement>(null);
  const [near, setNear] = useState(!isHeavy(file));
  useEffect(() => {
    if (near || !image.current) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setNear(true), {
      rootMargin: '200px',
    });
    observer.observe(image.current);
    return () => observer.disconnect();
  }, [near]);
  return (
    <img
      ref={image}
      src={near ? thumbnailUrl(file) : undefined}
      alt={near ? file.name : ''}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
};

export const FileTypeIcon = ({ file, size }: { file: FileView; size: number }) => {
  const icons: Record<FileView['type'], IconName> = {
    image: file.animated ? 'album' : 'photo',
    audio: 'music',
    video: 'movie',
    pdf: 'pdf',
    slide: 'slide',
    file: 'file',
  };
  return <Icon name={icons[file.type]} size={size} />;
};

export const FileDescription = ({ file }: { file: FileView }) => {
  const { traqOrigin } = useApp();
  return (
    <div class="file-description">
      <a href={`${traqOrigin}/files/${file.id}`}>
        <FileTypeIcon file={file} size={36} />
        <span>
          <span class="file-name" title={file.name} dir="ltr">
            {file.name}
          </span>
          <small>{formatBytes(file.size)}</small>
        </span>
      </a>
      <a href={rawUrl(file.id)} download={file.name} aria-label={`${file.name}をダウンロード`}>
        <Icon name="download" size={24} />
      </a>
    </div>
  );
};

const PlayMark = () => (
  <span class="file-play">
    <Icon name="play" size={24} />
  </span>
);

// 押すまで使わないので、画面を動かすスクリプトとは分けて、手が空いてから読み込む。
const loadViewer = async () => (await import('./image-viewer')).ImageViewer;

const ratioStyle = (file: FileView) => ({
  '--ratio': ratioOf(file).toFixed(4),
  '--width': sizeOfMedia(file).width.toFixed(1),
});

const ImageFile = ({ file }: { file: FileView }) => {
  const { traqOrigin } = useApp();
  const [Viewer, setViewer] = useState<typeof ImageViewer>();
  useEffect(() => whenIdle(() => void loadViewer().catch(() => undefined)), []);
  const onClick = (event: TargetedMouseEvent<HTMLAnchorElement>) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const { href } = event.currentTarget;
    loadViewer().then(
      (loaded) => setViewer(() => loaded),
      // 読み込めなければ、リンクとして働かせる。
      () => location.assign(href),
    );
  };
  return (
    <>
      <a
        href={`${traqOrigin}/files/${file.id}`}
        onClick={onClick}
        class="file-image"
        style={ratioStyle(file)}
        aria-label={`${file.name}を${file.animated ? '再生' : '拡大'}`}
      >
        <Picture file={file} />
        {file.animated && <PlayMark />}
      </a>
      {Viewer && <Viewer file={file} onClose={() => setViewer(undefined)} />}
    </>
  );
};

// 再生するまで動画は読み込まない。
const VideoFile = ({ file }: { file: FileView }) => (
  <div class="file-video" style={ratioStyle(file)}>
    <div class="file-video-overlay">
      <FileDescription file={file} />
    </div>
    <video
      controls
      controlsList="nodownload"
      preload="none"
      playsInline
      draggable={false}
      aria-label={file.name}
      poster={file.thumbnail ? thumbnailUrl(file) : undefined}
      src={rawUrl(file.id)}
    />
  </div>
);

const group = (files: FileView[]) => ({
  images: files.filter((file) => file.type === 'image'),
  videos: files.filter((file) => file.type === 'video'),
  audios: files.filter((file) => file.type === 'audio'),
  others: files.filter((file) => file.type === 'pdf' || file.type === 'slide' || file.type === 'file'),
});

// 縦に並べる添付の高さ (attachment.css) と、合わせた高さの上限。
const heights = { audio: 132, card: 64, rest: 24, gap: 12, all: 300 };

// カードに収まる分だけ出す。はみ出させると、本文が消えたり、添付が途中で切れたりする。
const fitting = (files: FileView[]) => {
  const upTo = (limit: number) => {
    let used = -heights.gap;
    const over = files.findIndex((file) => {
      used += heights.gap + (file.type === 'audio' ? heights.audio : heights.card);
      return used > limit;
    });
    return over === -1 ? files.length : over;
  };
  return upTo(heights.all) === files.length ? files : files.slice(0, upTo(heights.all - heights.gap - heights.rest));
};

export const MessageFiles = ({ files }: { files: FileView[] }) => {
  if (files.length === 0) return null;
  const { images, videos, audios, others } = group(files);
  const media = [...images, ...videos];
  if (media.length > 0) {
    const shown = media.slice(0, shownMedia);
    const rest = files.length - shown.length;
    return (
      <div
        class="media"
        style={{ width: Math.round(shown.reduce((total, file) => total + sizeOfMedia(file).width, 0)) }}
      >
        {shown.map((file) =>
          file.type === 'image' ? <ImageFile key={file.id} file={file} /> : <VideoFile key={file.id} file={file} />,
        )}
        {rest > 0 && <span class="files-rest">+{rest}</span>}
      </div>
    );
  }
  const shown = fitting([...audios, ...others]);
  return (
    <>
      {shown.map((file) =>
        file.type === 'audio' ? (
          <AudioPlayer key={file.id} file={file} />
        ) : (
          <div key={file.id} class="file-card">
            <FileDescription file={file} />
          </div>
        ),
      )}
      {files.length > shown.length && <span class="files-rest">+{files.length - shown.length}</span>}
    </>
  );
};

// 引用の中では、本家のMessageFileSummaryと同じくサムネイルとファイル名だけを1行ずつ並べる。
export const MessageFileSummary = ({ files }: { files: FileView[] }) => {
  const { images, videos, audios, others } = group(files);
  const names = [...audios, ...videos, ...others];
  return (
    <>
      {images.length > 0 && (
        <div class="file-summary">
          {images.map((file) => (
            <span key={file.id} class="file-summary-image">
              <Picture file={file} />
              {file.animated && <PlayMark />}
            </span>
          ))}
        </div>
      )}
      {names.length > 0 && (
        <div class="file-summary">
          {names.map((file) => (
            <span key={file.id} class="file-summary-file">
              <FileTypeIcon file={file} size={24} />
              <span dir="ltr">{file.name}</span>
            </span>
          ))}
        </div>
      )}
    </>
  );
};
