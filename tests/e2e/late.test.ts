import type { Page } from '@playwright/test';
import { expect, open, recordShifts, test } from './fixtures';

const waiting = 'main :is(.bone, [role="status"][aria-label="読み込んでいます"])';

const paths = [
  '/',
  '/users',
  '/users/alice',
  '/users/alice/recap/2026',
  '/channels',
  '/channels/gps/times/alice',
  '/stamps',
  '/stamps/iine',
  '/messages',
  '/groups',
  '/groups/SysAd',
  '/tags',
  '/subscriptions',
];

// 画面を移り、集計が届く前の枠が描かれてから、結果をまとめて届ける。枠が中身に替わったときに動いたものだけを記録する。
const visit = async (page: Page, path: string) => {
  const released = Promise.withResolvers<void>();
  await page.route('**/api/q/**', async (route) => {
    await released.promise;
    await route.continue();
  });
  await page.evaluate((href) => {
    const link = Object.assign(document.createElement('a'), { href });
    document.body.append(link);
    link.click();
    link.remove();
  }, path);
  await expect(page.locator(waiting).first()).toBeAttached();
  await page.waitForTimeout(100);
  await page.evaluate(() => Object.assign(window, { shifts: [] }));
  released.resolve();
  await expect(page.locator(waiting)).toHaveCount(0);
  await page.waitForLoadState('networkidle');
};

for (const [name, viewport] of [
  ['PC', { width: 1440, height: 1000 }],
  ['スマホ', { width: 390, height: 844 }],
] as const)
  for (const period of ['90d', 'all'])
    for (const path of paths)
      test(`${name}の ${path}?period=${period} で集計が遅れて届いても、先に出ていたものは動かない`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        const expectStill = await recordShifts(page);
        await open(page, '/playground');
        await visit(page, `${path}?period=${period}`);
        await expectStill(0.0001);
      });

test('タグを選んで、付いている人が遅れて届いても、下の一覧は動かない', async ({ page }) => {
  const expectStill = await recordShifts(page);
  await open(page, '/tags');
  await visit(page, '/tags?tag=Rust');
  await expect(page.locator('.members a').first()).toBeVisible();
  await expectStill(0.0001);
});
