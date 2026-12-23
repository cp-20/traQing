import type { Match, Route } from './lib/router';
import { matchRoute } from './lib/router';

const page = (path: string, file: string, load: Route['load'], filtered = true): Route => ({
  path,
  file,
  load,
  filtered,
});

export const routes: Route[] = [
  page('/', 'home', () => import('./pages/home')),
  page('/users', 'users', () => import('./pages/users')),
  page('/users/:name', 'user', () => import('./pages/user')),
  page('/users/:name/recap/:year', 'recap', () => import('./pages/recap'), false),
  page('/channels', 'channels', () => import('./pages/channels')),
  page('/channels/*', 'channel', () => import('./pages/channel')),
  page('/stamps', 'stamps', () => import('./pages/stamps')),
  page('/stamps/:name', 'stamp', () => import('./pages/stamp')),
  page('/messages', 'messages', () => import('./pages/messages')),
  page('/groups', 'groups', () => import('./pages/groups'), false),
  page('/groups/:name', 'group', () => import('./pages/group')),
  page('/tags', 'tags', () => import('./pages/tags'), false),
  page('/subscriptions', 'subscriptions', () => import('./pages/subscriptions')),
  page('/playground', 'playground', () => import('./pages/playground'), false),
  page('/admin/query-metrics', 'metrics', () => import('./pages/metrics'), false),
];

const notFound = page('*', 'not-found', () => import('./pages/not-found'), false);

export const allRoutes = [...routes, notFound];

export const findPage = (pathname: string): Match => matchRoute(routes, pathname) ?? { route: notFound, params: {} };
