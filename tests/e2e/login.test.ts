import { expect, test } from './fixtures';

test.use({ signedIn: false });

test('ログインすると、開こうとしていた画面に戻る', async ({ page, context, log }) => {
  const response = await page.goto('/stamps?period=7d&bots=1');
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle('ログイン | traQing');
  // ログイン前の画面では、スクリプトを読み込まない。
  expect(log.requests.filter((url) => url.endsWith('.js'))).toEqual([]);
  await page.getByRole('link', { name: 'traQでログイン' }).click();
  await expect(page).toHaveURL('/stamps?period=7d&bots=1');
  await expect(page.locator('main h1').first()).toHaveText('スタンプ');

  const cookies = await context.cookies();
  // 途中で使ったCookieは残さない。
  expect(cookies.map(({ name }) => name).filter((name) => name.startsWith('traq-'))).toEqual(['traq-auth-token']);
  const token = cookies.find(({ name }) => name === 'traq-auth-token');
  expect(token).toMatchObject({ value: 'user-token', httpOnly: true, secure: true });
  expect(await page.evaluate(() => document.cookie)).not.toContain('traq-auth-token');
});

test('戻り先に別のサイトを指定されても、自分のサイトの中に留まる', async ({ page }) => {
  for (const callback of [
    '//example.com/',
    '/\\example.com',
    'https://example.com',
    '/\t/example.com',
    'javascript:alert(1)',
  ]) {
    await page.goto(`/api/auth/request?${new URLSearchParams({ callback })}`, { waitUntil: 'commit' });
    await expect(page).toHaveURL('/');
  }
});

test('ログインしていなければ、APIは401を返す', async ({ request }) => {
  for (const path of ['/api/q/overview?period=30d&bots=0', '/api/messages', '/api/stamps', '/api/files/x']) {
    expect([path, (await request.get(path)).status()]).toEqual([path, 401]);
  }
  expect((await request.put('/api/subscriptions/x', { data: { level: 1 } })).status()).toBe(401);
});

test('外部のスクリプトは、Bearerトークンで呼び出せる', async ({ request }) => {
  const get = (token: string) =>
    request.get('/api/messages?groupBy=user&limit=3', { headers: { Authorization: `Bearer ${token}` } });
  expect((await get('wrong')).status()).toBe(401);
  const response = await get('user-token');
  expect(response.status()).toBe(200);
  expect(await response.json()).toHaveLength(3);
});

test('期限の切れたトークンでは、ログイン画面を出す', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'traq-auth-token', value: 'expired', url: baseURL }]);
  await page.goto('/users');
  await expect(page.getByRole('link', { name: 'traQでログイン' })).toBeVisible();
});

test('利用者ごとに違う応答を、途中の経路に保存させない', async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: 'traq-auth-token', value: 'user-token', url: baseURL }]);
  for (const path of ['/', '/api/q/me', '/api/messages', '/stamps/nothing', '/users/ALICE']) {
    const headers = (await page.request.get(path, { maxRedirects: 0 })).headers();
    expect([path, headers['cache-control']]).toEqual([path, expect.stringMatching(/private|no-store/)]);
    expect([path, headers['x-content-type-options'] ?? 'nosniff']).toEqual([path, 'nosniff']);
  }
});
