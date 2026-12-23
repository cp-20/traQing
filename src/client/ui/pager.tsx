import { formatCount } from '@/shared/format';
import { Icon } from './icon';

type Props = { size: number; limit: number; offset: number; onMove: (offset: number) => void };

export const Pager = ({ size, limit, offset, onMove }: Props) => {
  if (size <= limit) return null;
  const move = (next: number) => {
    onMove(next);
    window.scrollTo({ top: 0 });
  };
  return (
    <nav class="pager" aria-label="ページ">
      <button
        type="button"
        class="icon-button"
        aria-label="前のページ"
        disabled={offset === 0}
        onClick={() => move(Math.max(0, offset - limit))}
      >
        <Icon name="left" />
      </button>
      <span>
        {formatCount(offset + 1)}–{formatCount(Math.min(size, offset + limit))} / {formatCount(size)}
      </span>
      <button
        type="button"
        class="icon-button"
        aria-label="次のページ"
        disabled={offset + limit >= size}
        onClick={() => move(offset + limit)}
      >
        <Icon name="right" />
      </button>
    </nav>
  );
};
