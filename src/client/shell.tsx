import { Text } from './ui/label';
import type { ComponentChildren } from 'preact';
import { type Theme, useApp, useHref } from './lib/app-context';
import { useFlip } from './lib/use-flip';
import { FilterBar } from './ui/filter-bar';
import { Icon, type IconName } from './ui/icon';
import { SearchDialog } from './ui/search';
import { type Option, Segmented } from './ui/tabs';

type Item = { path: string; label: string; icon: IconName };

const main: Item[] = [
  { path: '/', label: 'ダッシュボード', icon: 'dashboard' },
  { path: '/users', label: 'ユーザー', icon: 'users' },
  { path: '/channels', label: 'チャンネル', icon: 'hash' },
  { path: '/stamps', label: 'スタンプ', icon: 'smile' },
];
const more: Item[] = [
  { path: '/messages', label: '投稿', icon: 'message' },
  { path: '/groups', label: 'グループ', icon: 'group' },
  { path: '/tags', label: 'タグ', icon: 'tag' },
];
const tools: Item[] = [
  { path: '/subscriptions', label: '通知管理', icon: 'bell' },
  { path: '/playground', label: 'API', icon: 'code' },
];

// markedのときは、いまの画面の印を付ける。印は、移った先まで滑る。
const NavLink = ({ path, label, icon, marked }: Item & { marked?: boolean }) => {
  const { location } = useApp();
  const href = useHref();
  const pathname = location.pathname.toLowerCase();
  const current = pathname === path ? 'page' : path !== '/' && pathname.startsWith(`${path}/`) ? 'true' : undefined;
  return (
    <a href={href(path)} aria-current={current}>
      {marked && current && <i class="nav-mark" data-key="mark" />}
      <Icon name={icon} />
      <Text>{label}</Text>
    </a>
  );
};

const NavList = ({ items }: { items: Item[] }) => (
  <div class="nav-list">
    {items.map((item) => (
      <NavLink key={item.path} {...item} marked />
    ))}
  </div>
);

const themes: Option<Theme>[] = [
  { value: 'light', label: 'ライト', icon: 'sun' },
  { value: 'auto', label: '自動', icon: 'auto' },
  { value: 'dark', label: 'ダーク', icon: 'moon' },
];

const ThemeSwitch = ({ name }: { name: string }) => {
  const { theme, setTheme } = useApp();
  return <Segmented label={name} value={theme} options={themes} onChange={setTheme} iconOnly />;
};

const Brand = () => (
  <a class="brand" href={useHref()('/')}>
    <img src="/logo.svg" alt="traQing" width={89} height={36} />
  </a>
);

const Sidebar = () => {
  const { location } = useApp();
  const root = useFlip<HTMLElement>(location.pathname);
  return (
    <nav ref={root} class="sidebar" aria-label="メイン">
      <Brand />
      <NavList items={main} />
      <NavList items={more} />
      <NavList items={tools} />
      <ThemeSwitch name="配色" />
    </nav>
  );
};

export const menuId = 'menu';

export const Shell = ({ filtered, children }: { filtered: boolean; children: ComponentChildren }) => (
  <>
    <a class="skip" href="#main">
      本文へ移動
    </a>
    <Sidebar />
    <header class="topbar" data-filtered={filtered || undefined}>
      <Brand />
      <SearchDialog />
      {filtered && <FilterBar />}
    </header>
    <main id="main" tabIndex={-1}>
      {children}
    </main>
    <nav class="tabbar" aria-label="メイン">
      {main.map((item) => (
        <NavLink key={item.path} {...item} label={item.path === '/' ? 'ホーム' : item.label} />
      ))}
      <button type="button" popovertarget={menuId}>
        <Icon name="menu" />
        <Text>メニュー</Text>
      </button>
    </nav>
    <div class="menu" id={menuId} popover="auto" aria-label="メニュー">
      <NavList items={more} />
      <NavList items={tools} />
      <ThemeSwitch name="画面の配色" />
    </div>
  </>
);
