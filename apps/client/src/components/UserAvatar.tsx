import clsx from 'clsx';
import type { FC, JSX } from 'react';
import type { User } from 'traq-bot-ts';
import { imageSources } from '@/lib/imageProxy';

type Props = {
  user: User;
  size?: number;
} & JSX.IntrinsicElements['img'];

export const UserAvatar: FC<Props> = ({ user, size = 24, ...props }) => {
  return (
    <img
      {...imageSources(`icon/${encodeURIComponent(user.name)}`, size)}
      decoding="async"
      width={size}
      height={size}
      loading="lazy"
      {...props}
      alt=""
      className={clsx('rounded-full object-cover', props.className)}
      style={{ width: size, height: size, ...props.style }}
    />
  );
};
