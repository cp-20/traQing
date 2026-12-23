import type { Server } from 'bun';
import { config } from '../config';
import { apiRoutes } from './api';
import { assetRoutes } from './assets';
import { toFailure } from './errors';
import { serveMyRecap, servePage } from './page';
import { failure } from './respond';

const ok = () => new Response('ok', { headers: { 'Cache-Control': 'no-store' } });
const starting = () =>
  new Response('準備中です。しばらくしてから読み込み直してください。', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '10' },
  });

const options = {
  port: config.port,
  // 大きなファイルの転送や、時間のかかる集計の途中で切らない。
  idleTimeout: 120,
  error: toFailure,
};

// 移行と初回の集計が終わるまでは、生きていることだけを答える。
export const listen = () => Bun.serve({ ...options, routes: { '/healthz': ok, '/readyz': starting, '/*': starting } });

export const openRoutes = (server: Server<undefined>) => {
  server.reload({
    ...options,
    routes: {
      '/healthz': ok,
      '/readyz': ok,
      ...apiRoutes,
      ...assetRoutes(),
      '/assets/*': () => failure(404, '見つかりません'),
      '/your-recap/:year': { GET: serveMyRecap },
      '/*': { GET: servePage },
    },
  });
};
