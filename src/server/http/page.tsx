import type { Transform } from 'node:stream';
import { constants, createBrotliCompress, createGzip, createZstdCompress } from 'node:zlib';
import type { BunRequest } from 'bun';
import { render } from 'preact-render-to-string';
import { App, themeCookie } from '@/client/app';
import type { Boot, Head, Theme } from '@/client/lib/app-context';
import { hasMath } from '@/client/lib/math-style';
import { type Late, lateQueue, type Payload, payloadId } from '@/client/lib/payload';
import type { Store } from '@/client/lib/query';
import { loadPage } from '@/client/lib/router';
import { findPage } from '@/client/routes';
import { filterCookie, parseFilterCookie } from '@/shared/filter';
import { config } from '../config';
import { dataState } from '../state';
import { getDirectory } from '../traq/directory';
import { clientBuild } from './assets';
import { authenticate, type Session } from './auth';
import { documentHead, errorDocument, htmlHeaders, loginDocument, mathStyle, mathStyleTag } from './document';
import { report, statusOf } from './errors';
import { execute } from './execute';
import { type Encoding, pickEncoding, respond } from './respond';

// 結果を待つ長さ。これを超えたものは、先に画面を送ってから同じ応答の続きで送る。
const patience = 150;
// 結果を見て初めて分かる問い合わせに備えて、描画を繰り返す回数。
const maxRounds = 4;

type Entry = { data?: unknown; error?: number; at: number; loading: boolean; done: Promise<unknown> };

// 描画中に求められた問い合わせを実行し、結果を覚える。1つの応答の間だけ使う。
const createStore = (session: Session) => {
  const entries = new Map<string, Entry>();
  const store: Store = {
    read: (key) => entries.get(key),
    subscribe: () => () => undefined,
    fetch: async () => undefined,
    revise: () => undefined,
    ensure: (key) => {
      if (entries.has(key)) return;
      const [name = '', query = ''] = key.split(/\?(.*)/s);
      const entry: Entry = { at: Date.now(), loading: true, done: Promise.resolve() };
      entry.done = execute(name, new URLSearchParams(query), session).then(
        (data) => {
          entry.data = data;
          entry.loading = false;
        },
        (error) => {
          report(error);
          entry.error = statusOf(error);
          entry.loading = false;
        },
      );
      entries.set(key, entry);
    },
  };
  return { store, entries };
};

const toLate = (key: string, { data, error }: Entry): Late => (error === undefined ? [key, data] : [key, null, error]);

// HTMLの中に書いても、途中でscript要素が終わらないようにする。
const embed = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

const readTheme = (value: string | null): Theme => (value === 'light' || value === 'dark' ? value : 'auto');

const encoders: Record<Encoding, () => Transform> = {
  zstd: () => createZstdCompress({ params: { [constants.ZSTD_c_compressionLevel]: 6 } }),
  br: () => createBrotliCompress({ params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }),
  gzip: () => createGzip({ level: 6 }),
};

// 画面を先に送り、残りの結果は揃った順に続けて送る。
const stream = (request: Request, html: string, waiting: [string, Entry][], status: number) => {
  const encoding = pickEncoding(request);
  const encoder = encoding && encoders[encoding]();
  const text = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start: async (controller) => {
      let open = true;
      const enqueue = (chunk: Uint8Array) => {
        // 読み込みが中断されたあとは、書き込めない。
        if (!open) return;
        try {
          controller.enqueue(chunk);
        } catch {
          open = false;
        }
      };
      const ended = new Promise<void>((resolve) => {
        if (!encoder) return resolve();
        encoder.on('data', enqueue);
        encoder.on('end', resolve);
        encoder.on('error', () => resolve());
      });
      const send = (chunk: string) => {
        if (!encoder) return enqueue(text.encode(chunk));
        encoder.write(chunk);
        (encoder as Transform & { flush: () => void }).flush();
      };
      send(html);
      let styled = html.includes(mathStyleTag);
      await Promise.all(
        waiting.map(async ([key, entry]) => {
          await entry.done;
          const late = embed(toLate(key, entry));
          const math = !styled && hasMath(late);
          styled ||= math;
          send(`${math ? mathStyle() : ''}<script>(self.${lateQueue}??=[]).push(${late})</script>`);
        }),
      );
      send('</body></html>');
      encoder?.end();
      await ended;
      if (open) controller.close();
    },
  });
  return new Response(body, {
    status,
    headers: { ...htmlHeaders, ...(encoding && { 'Content-Encoding': encoding }) },
  });
};

// 自分宛てのメンションを目立たせる。投稿のHTMLは全員で共有しているので、閲覧者ごとの違いはCSSで付ける。
const mentionStyle = async ({ me }: Session) => {
  const { groups } = await getDirectory();
  const mine = [...groups.values()].filter((group) => group.members.some(({ id }) => id === me.id));
  const selector = [me, ...mine].map(({ id }) => `[data-mention="${id}"]`).join();
  return `.markdown-body :is(${selector}){background:light-dark(#fdf6a8,#5a5312);border-radius:4px}`;
};

const redirect = (location: string) =>
  new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'private, no-store' } });

// TLSはトンネルで終わるため、利用者から見たプロトコルはヘッダーで受け取る。
const publicOrigin = (request: BunRequest, url: URL) => {
  const protocol = request.headers.get('X-Forwarded-Proto') === 'https' ? 'https:' : url.protocol;
  return `${protocol}//${url.host}`;
};

const renderApp = async (request: BunRequest, url: URL, theme: Theme, session: Session) => {
  const { store, entries } = createStore(session);
  const { route } = findPage(url.pathname);
  const [, style] = await Promise.all([loadPage(route), mentionStyle(session)]);
  const boot: Boot = {
    me: session.me,
    syncedAt: dataState().syncedAt,
    remembered: parseFilterCookie(request.cookies.get(filterCookie) ?? undefined),
    theme,
    origin: publicOrigin(request, url),
    traqOrigin: config.traqOrigin,
    imageOrigin: config.imageOrigin,
  };
  let title = '';
  let status = 200;
  let canonical: string | undefined;
  const head: Head = {
    set: (nextTitle, nextStatus = 200) => {
      title = nextTitle;
      status = nextStatus;
    },
    canonicalize: (pathname) => {
      canonical = pathname;
    },
  };
  const location = { pathname: url.pathname, search: url.search };
  const deadline = performance.now() + patience;
  let html: string;
  // 描画したあとに届いた結果を混ぜるとHTMLとデータが食い違うため、必ず描画で終える。
  for (let round = 1; ; round++) {
    html = render(<App boot={boot} store={store} head={head} location={location} />);
    const waiting = [...entries.values()].filter((entry) => entry.loading);
    const rest = deadline - performance.now();
    if (canonical || waiting.length === 0 || rest <= 0 || round === maxRounds) break;
    await Promise.race([Promise.all(waiting.map((entry) => entry.done)), Bun.sleep(rest)]);
  }
  if (canonical) return redirect(`${canonical}${url.search}`);

  const settled = [...entries].filter(([, entry]) => !entry.loading);
  const waiting = [...entries].filter(([, entry]) => entry.loading);
  const payload: Payload = {
    boot,
    data: settled.flatMap(([key, { data, error }]) => (error === undefined ? [[key, data]] : [])),
    errors: settled.flatMap(([key, { error }]) => (error === undefined ? [] : [[key, error]])),
    pending: waiting.map(([key]) => key),
  };
  const top = documentHead({
    title,
    theme,
    page: route.file,
    style,
    math: html.includes('class="katex"'),
    origin: boot.origin,
  });
  const body = `<body><div id="root">${html}</div><script type="application/json" id="${payloadId}">${embed(payload)}</script><script type="module" async src="${clientBuild().manifest.entry}"></script>`;
  if (waiting.length > 0) return stream(request, top + body, waiting, status);
  return respond(request, `${top}${body}</body></html>`, { status, headers: htmlHeaders });
};

export const servePage = async (request: BunRequest): Promise<Response> => {
  const url = new URL(request.url);
  const theme = readTheme(request.cookies.get(themeCookie));
  const options = { theme, origin: publicOrigin(request, url) };
  try {
    const session = await authenticate(request);
    if (!session) {
      return await respond(request, loginDocument(options, `${url.pathname}${url.search}`), { headers: htmlHeaders });
    }
    return await renderApp(request, url, theme, session);
  } catch (error) {
    report(error);
    const status = statusOf(error);
    const message = status === 502 ? 'traQに接続できませんでした。' : 'サーバーでエラーが発生しました。';
    return respond(request, errorDocument(options, message), { status, headers: htmlHeaders });
  }
};

// 1.xで使っていた、自分の振り返りへのリンク。
export const serveMyRecap = async (request: BunRequest<'/your-recap/:year'>): Promise<Response> => {
  const session = await authenticate(request).catch(() => undefined);
  if (!session) return servePage(request);
  return redirect(`/users/${encodeURIComponent(session.me.name)}/recap/${encodeURIComponent(request.params.year)}`);
};
