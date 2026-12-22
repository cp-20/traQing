import { Skeleton } from '@mantine/core';
import {
  IconDownload,
  IconFile,
  IconFileMusic,
  IconFileTypePdf,
  IconLibraryPhoto,
  IconMovie,
  IconPhoto,
  IconPlayerPlayFilled,
  IconPresentation,
} from '@tabler/icons-react';
import clsx from 'clsx';
import { type FC, type MouseEvent, useState } from 'react';
import { type FileMeta, useFileMetas } from '@/hooks/useServerData';
import { fileType, formatFileSize, groupFiles, imageThumbnail } from './file';
import './MessageFiles.css';

const rawUrl = (id: string) => `/api/files/${id}`;
const thumbnailUrl = (meta: FileMeta) => (imageThumbnail(meta) ? `${rawUrl(meta.id)}/thumbnail` : rawUrl(meta.id));
const traqUrl = (id: string) => `https://q.trap.jp/files/${id}`;

type FilesProps = { fileIds: string[] };
type FileProps = { meta: FileMeta };

// 描画と再生の方式は本家のMessageFileListに合わせる。動画は再生するまで読み込まない。
export const MessageFiles: FC<FilesProps> = ({ fileIds }) => {
  const { data } = useFileMetas(fileIds);
  if (!data) {
    return (
      <div className="traq-files-images">
        {fileIds.map((id) => (
          <Skeleton key={id} w={240} h={160} maw="100%" radius={6} />
        ))}
      </div>
    );
  }
  if (data.length === 0) return null;
  const { images, videos, audios, files } = groupFiles(data);
  return (
    <div className="flex flex-col gap-4">
      {images.length > 0 && (
        <div className="traq-files-images">
          {images.map((meta) => (
            <ImageFile key={meta.id} meta={meta} large={images.length === 1} />
          ))}
        </div>
      )}
      {videos.map((meta) => (
        <VideoFile key={meta.id} meta={meta} />
      ))}
      {audios.map((meta) => (
        <div key={meta.id} className="traq-file-audio">
          <FileDescription meta={meta} />
          {/* biome-ignore lint/a11y/useMediaCaption: 投稿された音声に字幕はない */}
          <audio controls preload="none" src={rawUrl(meta.id)} />
        </div>
      ))}
      {files.map((meta) => (
        <div key={meta.id} className="traq-file-card">
          <FileDescription meta={meta} />
        </div>
      ))}
    </div>
  );
};

const PlayIcon = () => (
  <span className="traq-file-play">
    <IconPlayerPlayFilled size={24} />
  </span>
);

const ImageFile: FC<FileProps & { large: boolean }> = ({ meta, large }) => {
  const [opened, setOpened] = useState(false);
  const thumbnail = imageThumbnail(meta);
  const open = (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    setOpened(true);
  };
  return (
    <>
      <a
        href={traqUrl(meta.id)}
        onClick={open}
        className={clsx('traq-file-image', large && 'traq-file-image-large')}
        aria-label={`${meta.name}を${meta.isAnimatedImage ? '再生' : '拡大'}`}
      >
        <img
          src={thumbnailUrl(meta)}
          alt={meta.name}
          width={large ? thumbnail?.width : undefined}
          height={large ? thumbnail?.height : undefined}
          loading="lazy"
          decoding="async"
          draggable={false}
        />
        {meta.isAnimatedImage && <PlayIcon />}
      </a>
      {opened && (
        <dialog
          ref={(dialog) => {
            if (dialog && !dialog.open) dialog.showModal();
          }}
          className="traq-file-viewer"
          onClose={() => setOpened(false)}
        >
          <form method="dialog">
            <button type="submit" aria-label="閉じる">
              <img src={rawUrl(meta.id)} alt={meta.name} />
            </button>
          </form>
        </dialog>
      )}
    </>
  );
};

const VideoFile: FC<FileProps> = ({ meta }) => {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={clsx('traq-file-video', !loaded && 'traq-file-video-unloaded')}>
      <div className="traq-file-video-overlay">
        <FileDescription meta={meta} />
      </div>
      {/* biome-ignore lint/a11y/useMediaCaption: 投稿された動画に字幕はない */}
      <video
        controls
        controlsList="nodownload"
        preload="none"
        playsInline
        draggable={false}
        aria-label={meta.name}
        src={rawUrl(meta.id)}
        onCanPlay={() => setLoaded(true)}
      />
    </div>
  );
};

const FileTypeIcon: FC<FileProps & { size: number }> = ({ meta, size }) => {
  const icons = {
    image: meta.isAnimatedImage ? IconLibraryPhoto : IconPhoto,
    audio: IconFileMusic,
    video: IconMovie,
    pdf: IconFileTypePdf,
    slide: IconPresentation,
    file: IconFile,
  };
  const Icon = icons[fileType(meta.mime)];
  return <Icon size={size} className="flex-none" />;
};

const FileDescription: FC<FileProps> = ({ meta }) => (
  <div className="traq-file-description">
    <a href={traqUrl(meta.id)}>
      <FileTypeIcon meta={meta} size={36} />
      <span className="min-w-0">
        <span className="block truncate" title={meta.name} dir="ltr">
          {meta.name}
        </span>
        <span className="traq-file-size">{formatFileSize(meta.size)}</span>
      </span>
    </a>
    <a href={rawUrl(meta.id)} download={meta.name} aria-label={`${meta.name}をダウンロード`}>
      <IconDownload size={24} />
    </a>
  </div>
);

// 引用の中では、本家と同じくサムネイルとファイル名だけを1行ずつ並べる。
export const MessageFileSummary: FC<FilesProps> = ({ fileIds }) => {
  const { data } = useFileMetas(fileIds);
  if (!data) return <Skeleton h={96} w={144} my={8} radius={6} />;
  const { images, videos, audios, files } = groupFiles(data);
  const others = [...audios, ...videos, ...files];
  return (
    <div className="flex flex-col gap-2 my-2">
      {images.length > 0 && (
        <div className="traq-file-summary">
          {images.map((meta) => (
            <a key={meta.id} href={traqUrl(meta.id)} className="traq-file-summary-image" aria-label={meta.name}>
              <img src={thumbnailUrl(meta)} alt="" loading="lazy" decoding="async" />
              {meta.isAnimatedImage && <PlayIcon />}
            </a>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className="traq-file-summary">
          {others.map((meta) => (
            <a key={meta.id} href={traqUrl(meta.id)} className="traq-file-summary-file">
              <FileTypeIcon meta={meta} size={24} />
              <span dir="ltr">{meta.name}</span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
};
