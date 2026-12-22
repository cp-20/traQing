import {
  IconDownload,
  IconFile,
  IconFileMusic,
  IconFileTypePdf,
  IconLibraryPhoto,
  IconMovie,
  IconPhoto,
  IconPresentation,
} from '@tabler/icons-react';
import type { FC } from 'react';
import type { FileMeta } from '@/hooks/useServerData';
import { fileType, formatFileSize, rawUrl, traqUrl } from './file';

type FileProps = { meta: FileMeta };

export const FileTypeIcon: FC<FileProps & { size: number }> = ({ meta, size }) => {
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

export const FileDescription: FC<FileProps> = ({ meta }) => (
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
