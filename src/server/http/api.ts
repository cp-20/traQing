import type { BunRequest } from 'bun';
import type { RawKind, RawParams } from '@/shared/queries';
import { queryRaw } from '../db/raw';
import { cached, dataState } from '../state';
import { traq } from '../traq/client';
import { proxyFile, proxyThumbnail } from '../traq/files';
import { authenticate, finishLogin, requestLogin, type Session, tokenCookie } from './auth';
import { toFailure } from './errors';
import { execute, measured } from './execute';
import { InvalidParam, isUuid, parseFields, rawFields } from './params';
import { failure, json } from './respond';

type Handler<P extends string> = (request: BunRequest<P>, session: Session) => Promise<Response> | Response;

const signedIn =
  <P extends string>(handler: Handler<P>) =>
  async (request: BunRequest<P>): Promise<Response> => {
    try {
      const session = await authenticate(request);
      if (!session) {
        request.cookies.delete(tokenCookie);
        return failure(401, 'ログインが必要です');
      }
      return await handler(request, session);
    } catch (error) {
      return toFailure(error);
    }
  };

const query: Handler<'/api/q/:name'> = async (request, session) => {
  const result = await execute(request.params.name, new URL(request.url).searchParams, session);
  // 画面が「何時点の集計か」を、期間の計算に使う。
  return json(request, result, { 'X-Synced-At': String(dataState().syncedAt) });
};

const raw = (kind: RawKind): Handler<string> => {
  return async (request) => {
    const { searchParams } = new URL(request.url);
    const params = parseFields<Omit<RawParams, 'kind'>>(rawFields, searchParams);
    const rows = await measured(`/${kind}`, searchParams, () =>
      cached(`raw:${kind}:${JSON.stringify(params)}`, () => queryRaw(kind, params)),
    );
    return json(request, rows);
  };
};

const subscribe: Handler<'/api/subscriptions/:id'> = async (request, { token }) => {
  const { id } = request.params;
  const { level } = (await request.json().catch(() => ({}))) as { level?: unknown };
  if (!isUuid(id) || typeof level !== 'number' || ![0, 1, 2].includes(level)) throw new InvalidParam();
  await traq.setSubscription(token, id, level);
  return new Response(null, { status: 204 });
};

const file: Handler<'/api/files/:id'> = (request) => {
  if (!isUuid(request.params.id)) throw new InvalidParam();
  return proxyFile(request.params.id, request);
};

const thumbnail: Handler<'/api/files/:id/thumbnail'> = (request) => {
  const type = new URL(request.url).searchParams.get('type') ?? 'image';
  if (!isUuid(request.params.id) || (type !== 'image' && type !== 'waveform')) throw new InvalidParam();
  return proxyThumbnail(request.params.id, type, request);
};

const guarded = (handler: (request: BunRequest) => Response | Promise<Response>) => async (request: BunRequest) => {
  try {
    return await handler(request);
  } catch (error) {
    return toFailure(error);
  }
};

export const apiRoutes = {
  '/api/auth/request': { GET: guarded(requestLogin) },
  '/api/auth/callback': { GET: guarded(finishLogin) },
  '/api/q/:name': { GET: signedIn(query) },
  '/api/me': { GET: signedIn((request, { me }) => json(request, me)) },
  '/api/messages': { GET: signedIn(raw('messages')) },
  '/api/stamps': { GET: signedIn(raw('stamps')) },
  '/api/subscriptions/:id': { PUT: signedIn(subscribe) },
  '/api/files/:id': { GET: signedIn(file) },
  '/api/files/:id/thumbnail': { GET: signedIn(thumbnail) },
  '/api/*': () => failure(404, '見つかりません'),
};
