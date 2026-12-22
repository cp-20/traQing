import { Skeleton } from '@mantine/core';
import { IconPlayerPlayFilled } from '@tabler/icons-react';
import clsx from 'clsx';
import { type FC, lazy, type MouseEvent, Suspense, useState } from 'react';
import { type FileMeta, useFileMetas } from '@/hooks/useServerData';
import { AudioPlayer } from './AudioPlayer';
import { FileDescription, FileTypeIcon } from './FileDescription';
import { groupFiles, imageThumbnail, rawUrl, traqUrl } from './file';
import './MessageFiles.css';

const ImageViewer = lazy(() => import('./ImageViewer'));

const thumbnailUrl = (meta: FileMeta) => (imageThumbnail(meta) ? `${rawUrl(meta.id)}/thumbnail` : rawUrl(meta.id));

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
        <AudioPlayer key={meta.id} meta={meta} />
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
        <Suspense>
          <ImageViewer meta={meta} onClose={() => setOpened(false)} />
        </Suspense>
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
