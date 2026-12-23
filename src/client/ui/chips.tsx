import { Text } from './label';
import type { VNode } from 'preact';
import { useState } from 'preact/hooks';
import { formatCount } from '@/shared/format';
import { Icon, type IconName } from './icon';

const limit = 4;

type Props<T> = { label: string; icon: IconName; items: T[] | undefined; children: (item: T) => VNode };

// 100個を超えて並ぶこともあるので、1行に収まる数だけを出し、残りは押されてから見せる。
// 狭い画面では1行に1つか2つしか並ばないので、名前と数だけを出す。
export const Chips = <T,>({ label, icon, items = [], children }: Props<T>) => {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const rest = Math.max(0, items.length - limit);
  return (
    <div class="chips" data-folded={!open || undefined} data-more={rest > 0 || undefined}>
      <span class="chips-label">
        <Icon name={icon} size={16} />
        <Text>{label}</Text>
      </span>
      {(open ? items : items.slice(0, limit)).map(children)}
      <button
        type="button"
        class="chip chip-more"
        aria-expanded={open}
        aria-label={open ? `${label}を折りたたむ` : `${label}${items.length}件をすべて表示`}
        onClick={() => setOpen(!open)}
      >
        {open ? (
          <Text>折りたたむ</Text>
        ) : (
          <Text>
            <span class="wide-only">+{formatCount(rest)}</span>
            <span class="narrow-only">
              {label} {formatCount(items.length)}
            </span>
          </Text>
        )}
        <Icon name={open ? 'fold' : 'down'} size={14} />
      </button>
    </div>
  );
};
