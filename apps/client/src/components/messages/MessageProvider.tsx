import type { Store, traQMarkdownIt } from '@traptitech/traq-markdown-it';
import { createContext, type FC, type ReactNode, useContext, useMemo } from 'react';
import useImmutableSWR from 'swr/immutable';
import { useChannels } from '@/hooks/useChannels';
import { useGroupsData, useMeData, useMessageStampsData, useUsersData } from '@/hooks/useServerData';
import { indexByIdAndName } from '@/utils/indexByIdAndName';
import { loadMath } from './math';

const MarkdownContext = createContext<traQMarkdownIt | undefined>(undefined);

// 開発サーバーはパーサーに同梱された辞書と数式レンダラーを使う。
const deferred = import.meta.env.PROD;

const loadLanguages = async (languages: string[]) => {
  if (!languages.includes('')) {
    const { default: common } = await import('highlight.js/lib/common');
    if (languages.every((name) => common.getLanguage(name))) return true;
  }
  const { default: extended } = await import('./extendedLanguages');
  if (languages.some((name) => name && !extended.getLanguage(name))) await import('highlight.js');
  return true;
};

export const useRenderedMessage = (content?: string) => {
  const parser = useContext(MarkdownContext);
  const languages = useMemo(() => {
    if (!deferred || !parser || !content || !/`{3}|~{3}/.test(content)) return [];
    const tokens: { type: string; info: string }[] = parser.md.parse(content, {});
    return tokens
      .filter((token) => token.type === 'fence')
      .map((token) => token.info.trim().split(/[\s:]/)[0])
      .filter((name) => !/^(no-?highlight|plain|text)$/i.test(name));
  }, [parser, content]);
  const { isLoading: loadingCode } = useImmutableSWR(languages.length ? ['highlight.js', languages] : null, () =>
    loadLanguages(languages),
  );
  const { isLoading: loadingMath } = useImmutableSWR(deferred && content?.includes('$') ? 'katex' : null, loadMath);
  return useMemo(
    () => (content !== undefined && !loadingCode && !loadingMath ? parser?.render(content) : undefined),
    [parser, content, loadingCode, loadingMath],
  );
};

// 投稿ごとにパーサーを作らず、一覧の集計と並行して辞書と描画処理を準備する。
export const MessageProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const { data: renderer } = useImmutableSWR('traq-markdown-it', () => import('@traptitech/traq-markdown-it'));
  const { data: me } = useMeData();
  const { data: users } = useUsersData();
  const { channels, getChannel } = useChannels();
  const { data: groups } = useGroupsData();
  const { data: stamps } = useMessageStampsData();
  const markdown = useMemo(() => {
    if (!renderer || !me || !users || !channels || !groups || !stamps) return;
    const userIndex = indexByIdAndName(users);
    const groupIndex = indexByIdAndName(groups);
    const stampIndex = indexByIdAndName(stamps);
    const stampFiles = new Map(stamps.map((stamp) => [stamp.fileId, stamp.id]));
    const store: Store = {
      getUser: (id) => userIndex.byId.get(id),
      getChannel,
      getUserGroup: (id) => groupIndex.byId.get(id),
      getMe: () => me,
      getStampByName: (name) => stampIndex.byName.get(name),
      getUserByName: (name) => userIndex.byName.get(name),
      generateUserHref: (id) => `https://q.trap.jp/user/${id}`,
      generateUserGroupHref: (id) => `https://q.trap.jp/group/${id}`,
      generateChannelHref: (id) => `https://q.trap.jp/channel/${id}`,
      generateStampHref: (fileId) => {
        const id = stampFiles.get(fileId);
        // ex-large (48px) を高精細な画面でも粗くしないため、本家のスタンプと同じ128pxまで使う。
        return id ? `https://image-proxy.trap.jp/stamp/${id}?format=webp&width=128&height=128` : `/api/files/${fileId}`;
      },
    };
    return new renderer.traQMarkdownIt(store, undefined, 'https://q.trap.jp');
  }, [renderer, me, users, channels, getChannel, groups, stamps]);

  return <MarkdownContext value={markdown}>{children}</MarkdownContext>;
};
