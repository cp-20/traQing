// 環境変数はここだけで読む。
const read = (name: string) => process.env[name] || undefined;

const required = (name: string) => {
  const value = read(name);
  if (!value) throw new Error(`環境変数 ${name} が設定されていません`);
  return value;
};

export const config = {
  port: Number(read('PORT') ?? 8080),
  get databaseUrl() {
    return required('DATABASE_URL');
  },
  // 同期や投稿の取得に使うBotのトークン。
  get traqToken() {
    return required('TRAQ_TOKEN');
  },
  get clientId() {
    return required('TRAQ_AUTH_CLIENT_ID');
  },
  traqOrigin: read('TRAQ_ORIGIN') ?? 'https://q.trap.jp',
  imageOrigin: read('IMAGE_ORIGIN') ?? 'https://image-proxy.trap.jp',
  // 0にすると、サーバー内の定期同期を止める。
  syncIntervalMinutes: Number(read('SYNC_INTERVAL_MINUTES') ?? 10),
  relationsIntervalHours: Number(read('RELATIONS_INTERVAL_HOURS') ?? 24),
};
