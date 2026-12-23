import type { BunRequest, CookieInit } from 'bun';
import type { UserRef } from '@/shared/types';
import { Cache } from '../cache';
import { config } from '../config';
import { traq, TraqError } from '../traq/client';
import { userRef } from '../traq/directory';

export const tokenCookie = 'traq-auth-token';
const verifierCookie = (state: string) => `traq-auth-code-verifier-${state}`;
const callbackCookie = (state: string) => `traq-auth-callback-${state}`;

export type Session = { token: string; me: UserRef };

const users = new Cache<UserRef | null>({ ttl: 600, maxEntries: 2000 });

const readToken = (request: Pick<BunRequest, 'headers' | 'cookies'>) => {
  const bearer = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  return request.cookies.get(tokenCookie) ?? bearer;
};

// トークンが無効ならundefined。traQに確かめられなかったときは例外にして、ログアウトとは区別する。
export const authenticate = async (request: Pick<BunRequest, 'headers' | 'cookies'>): Promise<Session | undefined> => {
  const token = readToken(request);
  if (!token) return undefined;
  const me = await users.get(token, async () => {
    try {
      return userRef(await traq.me(token));
    } catch (error) {
      if (error instanceof TraqError && (error.status === 401 || error.status === 403)) return null;
      throw error;
    }
  });
  return me ? { token, me } : undefined;
};

const random = (bytes: number) =>
  crypto.getRandomValues(new Uint8Array(bytes)).toBase64({ alphabet: 'base64url', omitPadding: true });

// 自分のサイトの中のパスだけを通す。「//example.com」や「/\example.com」は、ブラウザが別のサイトとして解釈する。
export const safePath = (value: string | null | undefined) => {
  if (!value?.startsWith('/')) return '/';
  const base = 'http://localhost';
  const url = URL.parse(value, base);
  return url?.origin === base ? `${url.pathname}${url.search}${url.hash}` : '/';
};

const temporary: CookieInit = { maxAge: 60 * 60, secure: true, httpOnly: true, sameSite: 'lax' };
const redirect = (location: string) =>
  new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'no-store' } });

export const requestLogin = (request: BunRequest) => {
  const state = random(12);
  const verifier = random(32);
  const challenge = new Bun.CryptoHasher('sha256').update(verifier).digest('base64url');
  request.cookies.set(verifierCookie(state), verifier, temporary);
  request.cookies.set(callbackCookie(state), safePath(new URL(request.url).searchParams.get('callback')), temporary);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.clientId,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return redirect(`${config.traqOrigin}/api/v3/oauth2/authorize?${params}`);
};

export const finishLogin = async (request: BunRequest) => {
  const params = new URL(request.url).searchParams;
  const code = params.get('code');
  const state = params.get('state');
  const verifier = state && request.cookies.get(verifierCookie(state));
  // 許可しなかったときや、時間が過ぎたとき。もう一度ログイン画面から始める。
  if (!code || !state || !verifier) return redirect('/');
  const res = await fetch(`${config.traqOrigin}/api/v3/oauth2/token`, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      code,
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const callback = safePath(request.cookies.get(callbackCookie(state)));
  request.cookies.delete(verifierCookie(state));
  request.cookies.delete(callbackCookie(state));
  if (!res.ok) return redirect('/');
  const { access_token: token, expires_in: maxAge } = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  request.cookies.set(tokenCookie, token, { secure: true, httpOnly: true, sameSite: 'none', maxAge });
  return redirect(callback);
};
