import { hydrate } from 'preact';
import { queryUrl } from '@/shared/queries';
import { App } from './app';
import type { Head } from './lib/app-context';
import { whenIdle } from './lib/idle';
import { hasMath, loadMathStyle } from './lib/math-style';
import { watchActions } from './lib/motion';
import { interceptLinks, navigate } from './lib/navigation';
import { type Late, lateQueue, type Payload, payloadId } from './lib/payload';
import { QueryError, QueryStore } from './lib/query';
import { loadPage } from './lib/router';
import { trackScroll } from './lib/scroll';
import { installStyleUnits } from './lib/style-units';
import { findPage, routes } from './routes';
import { finishHydration, markHydration } from './ui/deferred';

let onSynced: (syncedAt: number) => void = () => undefined;

const store = new QueryStore(async (key) => {
  const res = await fetch(queryUrl(key));
  // ログインの期限が切れたら、サーバーが返すログイン画面に切り替える。
  if (res.status === 401) window.location.reload();
  if (!res.ok) throw new QueryError(res.status);
  const syncedAt = Number(res.headers.get('X-Synced-At'));
  if (syncedAt) onSynced(syncedAt);
  const json = await res.text();
  // 表示してからCSSを読み込むと、数式の大きさが変わって下の内容が動く。
  if (hasMath(json)) await loadMathStyle();
  return JSON.parse(json);
});

const head: Head = {
  set: (title) => {
    document.title = `${title} | traQing`;
  },
  canonicalize: (pathname) =>
    void navigate(`${pathname}${window.location.search}`, { replace: true, keepScroll: true }),
};

const receive = ([key, data, status]: Late) => {
  finishHydration();
  if (status) store.fail(key, status);
  else store.seed(key, data);
};

const start = async () => {
  const root = document.getElementById('root');
  const payload = document.getElementById(payloadId)?.textContent;
  // ログイン画面には、動かすものがない。
  if (!root || !payload) return;
  const { boot, data, errors, pending } = JSON.parse(payload) as Payload;
  for (const [key, value] of data) store.seed(key, value);
  for (const [key, status] of errors) store.fail(key, status);
  for (const key of pending) store.expect(key);

  const { pathname, search } = window.location;
  await loadPage(findPage(pathname).route);
  markHydration(() =>
    hydrate(
      <App
        boot={boot}
        store={store}
        head={head}
        location={{ pathname, search }}
        onSync={(listener) => {
          onSynced = listener;
        }}
      />,
      root,
    ),
  );

  // 先に届いた分も、サーバーと同じ内容で描画を終えてから反映する。
  const target = window as unknown as Record<string, { push: (item: Late) => void } & Iterable<Late>>;
  for (const item of target[lateQueue] ?? []) receive(item);
  target[lateQueue] = Object.assign([], { push: receive });
  // 通信が途中で切れて届かなかった分は、画面から取りに行く。
  const recover = () => {
    if (pending.length > 0) finishHydration();
    for (const key of pending)
      if (store.read(key)?.data === undefined && store.read(key)?.error === undefined) void store.fetch(key);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', recover, { once: true });
  else recover();

  interceptLinks();
  trackScroll();

  const refresh = () => {
    if (document.visibilityState !== 'visible') return;
    finishHydration();
    store.refreshVisible();
  };
  document.addEventListener('visibilitychange', refresh);
  setInterval(refresh, 5 * 60_000);

  // 手が空いたときに全画面のコードを読み込み、移動するときの通信をデータだけにする。
  whenIdle(() => {
    for (const route of routes) loadPage(route).catch(() => undefined);
  });
};

installStyleUnits();
// popstateは登録した順に届くので、画面を描き替える処理より先に登録する。
watchActions();
void start();
