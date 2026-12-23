import type { ComponentChildren } from 'preact';
import { render } from 'preact-render-to-string';
import type { Theme } from '@/client/lib/app-context';
import { mathStyleId } from '@/client/lib/math-style';
import { config } from '../config';
import { clientBuild } from './assets';

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);

const description = 'traQの統計情報をまとめたサービス';

type Options = {
  title: string;
  theme: Theme;
  // 画面のファイル名。先に読み込むスクリプトを決める。省くとスクリプトを読み込まない。
  page?: string;
  style?: string;
  // 数式があるか。あとから数式用のCSSを読み込むと、フォントが増えて画面全体を配置し直すことになる。
  math?: boolean;
  origin: string;
};

// HTMLが途中まで届いた状態で描かれると、右寄せや中央寄せの部分が、続きが届いたときに動く。
// 画面の見出しが揃うまで最初の描画を待つ。本文全体を待つと、描画が2倍以上遅くなる。
const waitForHeader = '<link rel="expect" href="#page-header" blocking="render">';

export const mathStyleTag = `<style id="${mathStyleId}">`;
export const mathStyle = () => `${mathStyleTag}${clientBuild().mathStyle}</style>`;

// CSSは圧縮後で10KBに満たない。HTMLに含め、最初の描画までの往復を1回にする。
export const documentHead = ({ title, theme, page, style = '', math, origin }: Options) => {
  const { manifest, style: base } = clientBuild();
  const scripts = page ? [manifest.entry, ...(manifest.pages[page] ?? [])] : [];
  return `<!doctype html><html lang="ja" data-theme="${theme}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${escape(title)} | traQing</title>${page ? waitForHeader : ''}<style>${base}${style}</style>${math ? mathStyle() : ''}${[
    ...new Set(scripts),
  ]
    .map((src) => `<link rel="modulepreload" href="${src}">`)
    .join(
      '',
    )}<link rel="preconnect" href="${escape(config.imageOrigin)}"><link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="icon" href="/icon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" media="(prefers-color-scheme: light)" content="#f4f5f7"><meta name="theme-color" media="(prefers-color-scheme: dark)" content="#111315"><meta name="description" content="${description}"><meta property="og:title" content="${escape(title)} | traQing"><meta property="og:description" content="${description}"><meta property="og:site_name" content="traQing"><meta property="og:locale" content="ja"><meta property="og:type" content="website"><meta property="og:image" content="${escape(origin)}/og.png"></head>`;
};

export const htmlHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-cache',
  Vary: 'Cookie, Accept-Encoding',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

const Notice = ({ children }: { children: ComponentChildren }) => (
  <main class="login">
    <img src="/logo.svg" alt="traQing" width={223} height={90} />
    {children}
  </main>
);

const notice = (options: Omit<Options, 'page'>, children: ComponentChildren) =>
  `${documentHead(options)}<body>${render(<Notice>{children}</Notice>)}</body></html>`;

// ログイン前の画面。スクリプトを使わない。
export const loginDocument = (options: Omit<Options, 'page' | 'title'>, path: string) =>
  notice(
    { ...options, title: 'ログイン' },
    <>
      <p>{description}です。利用するにはtraQへのログインが必要です。</p>
      <a class="button" href={`/api/auth/request?${new URLSearchParams({ callback: path })}`}>
        traQでログイン
      </a>
    </>,
  );

export const errorDocument = (options: Omit<Options, 'page' | 'title'>, message: string) =>
  notice(
    { ...options, title: 'エラー' },
    <>
      <p>{message}</p>
      <a class="button" href="">
        もう一度読み込む
      </a>
    </>,
  );
