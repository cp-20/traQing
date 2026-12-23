import type { ComponentChildren } from 'preact';
import type { Compared } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { useSearchState } from '../lib/use-search-state';
import { RollingCount } from './count';
import { Icon, type IconName } from './icon';
import { Text } from './label';
import { Change } from './ranking';

// 図で見ている範囲を変えるリンク。押しても、読んでいる位置は動かさない。
export const useZoomLink = () => {
  const { link } = useSearchState();
  return (path: string | undefined) => ({ href: link({ in: path, page: undefined }), 'data-keep-scroll': '' });
};

type CrumbsProps = {
  icon: IconName;
  // 全体を見ているときの名前。
  whole: string;
  path: string | null | undefined;
  // 見ている範囲そのものの画面。
  pageOf: (path: string) => string | undefined;
};

// 見ている範囲までの道のり。
export const Crumbs = ({ icon, whole, path, pageOf }: CrumbsProps) => {
  const href = useHref();
  const zoom = useZoomLink();
  if (!path) return <FigureName icon={icon} name={whole} />;
  const names = path.split('/');
  const page = pageOf(path);
  const last = <Text>{names.at(-1)}</Text>;
  return (
    <nav class="crumbs" aria-label="階層">
      <a class="button" title={whole} aria-label={whole} {...zoom(undefined)}>
        <Icon name={icon} />
      </a>
      {names.slice(0, -1).map((name, index) => (
        <a key={index} class="button" {...zoom(names.slice(0, index + 1).join('/'))}>
          <Text>{name}</Text>
        </a>
      ))}
      {page ? (
        <a class="button" aria-current="true" title={path} href={href(page)}>
          {last}
          <Icon name="right" size={16} />
        </a>
      ) : (
        <span class="button" aria-current="true">
          {last}
        </span>
      )}
    </nav>
  );
};

export const FigureName = ({ icon, name }: { icon: IconName; name: string }) => (
  <span class="figure-name">
    <Icon name={icon} />
    <Text>{name}</Text>
  </span>
);

type HeaderProps = {
  place: ComponentChildren;
  value: Compared | undefined;
  unit?: string;
  children?: ComponentChildren;
};

// 図の見出し。何を見ているかと、その合計。
export const FigureHeader = ({ place, value, unit = '件', children }: HeaderProps) => (
  <header class="figure-header">
    {place}
    <strong>
      {value ? <RollingCount value={value.count} /> : <span class="bone" style={{ width: 80, height: 18 }} />}
      {unit}
    </strong>
    {value && <Change {...value} />}
    {children}
  </header>
);
