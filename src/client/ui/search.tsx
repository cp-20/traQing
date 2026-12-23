import type { TargetedKeyboardEvent } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { SearchHit } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { navigate } from '../lib/navigation';
import { targetPath } from '../lib/paths';
import { useQuery } from '../lib/query';
import { Icon } from './icon';
import { TargetLabel } from './ranking';

type Props = {
  type?: keyof typeof kinds;
  onSelect: (hit: SearchHit) => void;
};

// 種類は、アイコンで見分ける。
const kinds = {
  user: { label: 'ユーザー', icon: 'user' },
  channel: { label: 'チャンネル', icon: 'hash' },
  stamp: { label: 'スタンプ', icon: 'smile' },
  group: { label: 'グループ', icon: 'group' },
  tag: { label: 'タグ', icon: 'tag' },
} as const;

const useDebounced = (value: string, delay: number) => {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
};

// 入力に合わせて候補を出す。上下キーで選び、Enterで決める。
export const SearchBox = ({ type, onSelect }: Props) => {
  const label = type ? kinds[type].label : '検索';
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const query = useDebounced(text.trim(), 80);
  const { data } = useQuery('search', query ? { q: query, type, limit: type ? 8 : 5 } : null);
  const hits = text.trim() ? (data ?? []) : [];
  const listId = `search-${type ?? 'all'}`;

  const select = (hit: SearchHit | undefined) => {
    if (!hit) return;
    setText('');
    onSelect(hit);
  };
  const onKeyDown = (event: TargetedKeyboardEvent<HTMLInputElement>) => {
    // 日本語の変換を確定するEnterでは決めない。
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((active + step + hits.length) % Math.max(1, hits.length));
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      select(hits[active]);
    }
  };
  return (
    <div class="search-box">
      <div class="search-input">
        <Icon name={type ? kinds[type].icon : 'search'} />
        <input
          type="text"
          inputMode="search"
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls={listId}
          aria-activedescendant={hits.length > 0 ? `${listId}-${active}` : undefined}
          aria-label={type ? `${label}を検索` : label}
          placeholder={label}
          autoComplete="off"
          spellcheck={false}
          value={text}
          onInput={(event) => {
            setText(event.currentTarget.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      {text.trim() !== '' && (
        <div class="search-hits" role="listbox" id={listId} aria-label="候補">
          {hits.map((hit, index) => (
            <button
              key={`${hit.type}-${hit.id}`}
              type="button"
              role="option"
              id={`${listId}-${index}`}
              tabIndex={-1}
              aria-selected={index === active}
              onPointerMove={() => setActive(index)}
              onClick={() => select(hit)}
            >
              <TargetLabel target={hit} mixed={!type} />
              {!type && (
                <span class="search-type">
                  <Icon name={kinds[hit.type].icon} size={16} />
                  <span class="sr-only">{kinds[hit.type].label}</span>
                </span>
              )}
            </button>
          ))}
          {data && query === text.trim() && hits.length === 0 && <p class="notice">見つかりませんでした</p>}
        </div>
      )}
    </div>
  );
};

// 全画面共通の検索。「/」かCtrl+Kで開く。
export const SearchDialog = () => {
  const dialog = useRef<HTMLDialogElement>(null);
  // 閉じるたびに変えて、入力した文字を消す。
  const [turn, setTurn] = useState(0);
  const href = useHref();
  // 描画を待つと、続けて打った文字が入力欄に届かず、ほかのショートカットキーとして働く。
  const open = () => dialog.current?.open || dialog.current?.showModal();

  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
      const slash = event.key === '/' && !typing && !event.ctrlKey && !event.metaKey;
      if (!slash && !(event.key === 'k' && (event.ctrlKey || event.metaKey))) return;
      event.preventDefault();
      open();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  const select = (hit: SearchHit) => {
    dialog.current?.close();
    const path = targetPath(hit);
    if (path) void navigate(href(path));
  };
  return (
    <>
      <button type="button" class="search-button" aria-label="検索" aria-keyshortcuts="/" onClick={open}>
        <Icon name="search" />
        <span class="text wide-only">検索</span>
        <kbd class="wide-only">/</kbd>
      </button>
      <dialog
        ref={dialog}
        class="search-dialog"
        aria-label="検索"
        onClose={() => setTurn(turn + 1)}
        onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      >
        <SearchBox key={turn} onSelect={select} />
      </dialog>
    </>
  );
};
