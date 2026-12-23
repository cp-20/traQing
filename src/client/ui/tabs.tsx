import { useEffect } from 'preact/hooks';
import { useFlip } from '../lib/use-flip';
import { Icon, type IconName } from './icon';
import { Label } from './label';

// shortは、狭い画面で出す名前。labelの先頭の部分にする。
export type Option<T extends string> = { value: T; label: string; short?: string; icon?: IconName };

type Props<T extends string> = {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
  // 絵だけで誰にでも伝わる切り替えに使う。名前は、読み上げと、触れたときに出す。
  iconOnly?: boolean;
};

// 1つだけ選ぶ切り替え。ラジオボタンなので、矢印キーでも選べる。
export const Segmented = <T extends string>({ label, value, options, onChange, iconOnly }: Props<T>) => {
  const root = useFlip<HTMLFieldSetElement>(value);
  // 幅が足りず横にスクロールするときは、選んでいるものが見える位置にする。
  useEffect(() => {
    const selected = root.current?.querySelector(':checked')?.parentElement;
    if (!root.current || !selected) return;
    root.current.scrollLeft = selected.offsetLeft - (root.current.clientWidth - selected.offsetWidth) / 2;
  }, [value, root]);
  return (
    <fieldset ref={root} class="segmented" data-icons={iconOnly || undefined} aria-label={label}>
      {options.map((option) => (
        <label key={option.value} title={iconOnly ? option.label : undefined}>
          <input
            type="radio"
            name={label}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          {option.value === value && <i class="thumb" data-key="thumb" />}
          <span>
            {option.icon && <Icon name={option.icon} size={iconOnly ? 18 : 16} />}
            {iconOnly ? (
              <span class="sr-only">{option.label}</span>
            ) : (
              <Label text={option.label} short={option.short} />
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
};
