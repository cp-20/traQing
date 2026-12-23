import type { StampRef, UserRef } from '@/shared/types';
import { useApp } from '../lib/app-context';

const sizes = [48, 64, 96, 128, 256, 512];
const pixels = (size: number) => sizes.find((candidate) => candidate >= size) ?? 1024;

type ImageProps = { kind: 'avatar' | 'stamp'; name: string; alt: string; size: number; eager?: boolean };

const ProxyImage = ({ kind, name, alt, size, eager }: ImageProps) => {
  const { imageOrigin } = useApp();
  const url = (width: number) =>
    `${imageOrigin}/${kind === 'avatar' ? 'icon' : kind}/${encodeURIComponent(name)}?format=webp&width=${width}&height=${width}`;
  return (
    <img
      class={kind}
      src={url(pixels(size))}
      // 省くと、同じ要素を使い回したときに空の値が残り、直接開いたときと食い違う。
      srcset={`${url(pixels(size))} 1x, ${url(pixels(size * 2))} 2x`}
      alt={alt}
      width={size}
      height={size}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
    />
  );
};

// 名前が隣に書いてある場所で使うため、代替テキストは空にする。
export const Avatar = ({ user, size, eager }: { user: Pick<UserRef, 'name'> | null; size: number; eager?: boolean }) =>
  user ? (
    <ProxyImage kind="avatar" name={user.name} alt="" size={size} eager={eager} />
  ) : (
    <span class="image-missing" style={{ width: size, height: size }} />
  );

export const Stamp = ({ stamp, size, eager }: { stamp: StampRef | null; size: number; eager?: boolean }) =>
  stamp ? (
    <ProxyImage kind="stamp" name={stamp.id} alt={`:${stamp.name}:`} size={size} eager={eager} />
  ) : (
    <span class="image-missing" style={{ width: size, height: size }} />
  );
