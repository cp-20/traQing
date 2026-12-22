import clsx from 'clsx';
import type { FC, JSX } from 'react';
import { imageSources } from '@/lib/imageProxy';

type Props = {
  stampId: string;
  size?: number;
} & JSX.IntrinsicElements['img'];

export const StampImage: FC<Props> = ({ stampId, size = 24, ...props }) => {
  return (
    <img
      {...imageSources(`stamp/${stampId}`, size)}
      decoding="async"
      width={size}
      height={size}
      loading="lazy"
      {...props}
      alt=""
      className={clsx('object-contain', props.className)}
    />
  );
};
