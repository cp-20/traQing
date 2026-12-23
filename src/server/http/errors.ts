import { TraqError } from '../traq/client';
import { NotFound } from '../views';
import { InvalidParam } from './params';
import { failure } from './respond';

export const statusOf = (error: unknown): number => {
  if (error instanceof InvalidParam) return 400;
  if (error instanceof NotFound) return 404;
  if (error instanceof TraqError) return error.status < 500 ? error.status : 502;
  return 500;
};

const messages: Record<number, string> = {
  400: '引数が正しくありません',
  404: '見つかりません',
  502: 'traQに接続できませんでした',
};

export const report = (error: unknown) => {
  if (statusOf(error) >= 500) console.error('[http] 応答を作れませんでした', error);
};

export const toFailure = (error: unknown): Response => {
  report(error);
  const status = statusOf(error);
  return failure(
    status,
    messages[status] ?? (error instanceof TraqError ? error.message : 'サーバーでエラーが発生しました'),
  );
};
