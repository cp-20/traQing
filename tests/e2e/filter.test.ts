import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures';

const period = (page: Page) => page.locator('.period-button');
const bots = (page: Page) => page.getByRole('switch');
const total = async (page: Page) =>
  Number((await page.locator('.metric-value .sr-only').first().textContent())?.replaceAll(',', ''));
const settled = (page: Page) => expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);

test('選んだ期間は、画面を移っても開き直しても残る', async ({ page }) => {
  await open(page, '/');
  await expect(period(page)).toContainText('過去30日間');
  await period(page).click();
  await page.getByRole('button', { name: '7日間', exact: true }).click();
  await expect(page).toHaveURL('/?period=7d&bots=0');

  await page.getByRole('navigation', { name: 'メイン' }).first().getByRole('link', { name: 'ユーザー' }).click();
  await expect(page).toHaveURL('/users?period=7d&bots=0');
  await expect(period(page)).toContainText('過去7日間');
  // 期間が関係しない画面を挟んでも忘れない。
  await page.getByRole('link', { name: 'グループ', exact: true }).first().click();
  await expect(page.locator('.filter-bar')).toHaveCount(0);
  await page.getByRole('link', { name: 'チャンネル', exact: true }).first().click();
  await expect(period(page)).toContainText('過去7日間');

  // 期間の書かれていないURLを開いたときは、前回の選択を使う。
  await open(page, '/stamps');
  await expect(period(page)).toContainText('過去7日間');
});

test('URLに書かれた期間は、前回の選択より優先する', async ({ page }) => {
  await open(page, '/?period=7d&bots=0');
  await period(page).click();
  await page.getByRole('button', { name: '90日間' }).click();
  await expect(period(page)).toContainText('過去90日間');
  await open(page, '/users?period=2026&bots=1');
  await expect(period(page)).toContainText('2026年');
  await expect(bots(page)).toBeChecked();
});

test('Botは最初から除かれていて、選ぶと含まれる', async ({ page }) => {
  await open(page, '/');
  await expect(bots(page)).not.toBeChecked();
  const before = await total(page);
  await bots(page).click();
  await expect(bots(page)).toBeChecked();
  await expect(page).toHaveURL(/bots=1/);
  await settled(page);
  expect(await total(page)).toBeGreaterThan(before);

  await open(page, '/users');
  await expect(bots(page)).toBeChecked();
  await expect(page.locator('.rows')).toContainText('@BOT_reporter');
  await bots(page).click();
  await expect(page.locator('.rows')).not.toContainText('@BOT_reporter');
});

test('Botの画面では、除く設定でもそのBotを数える', async ({ page }) => {
  await open(page, '/users/BOT_reporter');
  await expect(bots(page)).not.toBeChecked();
  expect(await total(page)).toBeGreaterThan(0);
});

test('前後の期間へ移り、戻る操作で元の期間に戻る', async ({ page }) => {
  await open(page, '/?period=2026-11&bots=0');
  await page.getByRole('button', { name: '前の期間' }).click();
  await expect(period(page)).toContainText('2026年10月');
  await page.getByRole('button', { name: '前の期間' }).click();
  await expect(period(page)).toContainText('2026年9月');
  await page.goBack();
  await expect(period(page)).toContainText('2026年10月');
  await page.getByRole('button', { name: '次の期間' }).click();
  await expect(period(page)).toContainText('2026年11月');
});

test('期間の書かれていないURLから期間を変えても、戻ると元の期間に戻る', async ({ page }) => {
  await open(page, '/');
  await page.getByRole('navigation', { name: 'メイン' }).first().getByRole('link', { name: 'ユーザー' }).click();
  await expect(page).toHaveURL('/users');
  await period(page).click();
  await page.getByRole('button', { name: '90日間', exact: true }).click();
  await expect(page).toHaveURL('/users?period=90d&bots=0');
  await page.goBack();
  await expect(page).toHaveURL('/users');
  await expect(period(page)).toContainText('過去30日間');
  // 戻った先から移っても、見ている期間を引き継ぐ。
  await page.getByRole('link', { name: 'チャンネル', exact: true }).first().click();
  await expect(period(page)).toContainText('過去30日間');
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(period(page)).toContainText('過去30日間');
});

test('前回の選択と違う期間のURLを開いたときも、その期間のまま画面を移る', async ({ page }) => {
  await open(page, '/');
  await period(page).click();
  await page.getByRole('button', { name: '7日間', exact: true }).click();
  await expect(page).toHaveURL('/?period=7d&bots=0');
  await open(page, '/?period=30d&bots=0');
  await page.getByRole('link', { name: 'チャンネル', exact: true }).first().click();
  await expect(page).toHaveURL(/\/channels/);
  await expect(period(page)).toContainText('過去30日間');
});

test('キーボードだけで期間とBotを変えられる', async ({ page }) => {
  await open(page, '/');
  await page.keyboard.press('[');
  await expect(period(page)).not.toContainText('過去30日間');
  await page.keyboard.press(']');
  await expect(period(page)).toContainText('過去30日間');
  await page.keyboard.press('b');
  await expect(bots(page)).toBeChecked();
  // 文字を入力している間は、ショートカットキーとして扱わない。
  await page.keyboard.press('/');
  await page.keyboard.type('b[');
  await expect(page.getByRole('combobox')).toHaveValue('b[');
  await expect(bots(page)).toBeChecked();
});

test('「/」に続けて打った文字は、ショートカットではなく検索欄に入る', async ({ page }) => {
  await open(page, '/');
  // 次のキーが描画より先に届いても取りこぼさないよう、押した処理の中で入力欄へ移る。
  const focused = await page.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    return document.activeElement?.getAttribute('role');
  });
  expect(focused).toBe('combobox');
  // 閉じると入力した文字は消え、元の場所に戻る。
  await page.keyboard.type('gps');
  await expect(page.getByRole('combobox')).toHaveValue('gps');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.keyboard.press('/');
  await expect(page.getByRole('combobox')).toHaveValue('');
});

test('好きな日付の範囲を選べる', async ({ page }) => {
  await open(page, '/');
  await period(page).click();
  // 逆順に入力しても、正しい順に直す。
  await page.getByLabel('開始日').fill('2026-12-10');
  await page.getByLabel('終了日').fill('2026-12-01');
  await page.getByRole('button', { name: '表示', exact: true }).click();
  await expect(period(page)).toContainText('2026年12/1〜12/10');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await period(page).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(period(page)).toBeFocused();
});

test('推移の図を押すと、その日に絞り込む', async ({ page }) => {
  await open(page, '/');
  const plot = page.locator('.chart-plot');
  const box = await plot.boundingBox();
  await plot.hover({ position: { x: 5, y: 50 } });
  const label = await page.locator('.tooltip span').first().textContent();
  await page.mouse.click((box?.x ?? 0) + 5, (box?.y ?? 0) + 50);
  const [, year, month, day] = label?.match(/^(\d+)\/(\d+)\/(\d+)/) ?? [];
  await expect(period(page)).toContainText(`${year}年${month}月${day}日`);
});

test('条件を変えている間は、前の結果を残したまま新しい結果に入れ替える', async ({ page }) => {
  await open(page, '/');
  const held = Promise.withResolvers<void>();
  await page.route('**/api/q/**', async (route) => {
    await held.promise;
    await route.continue();
  });
  await period(page).click();
  await page.getByRole('button', { name: '7日間', exact: true }).click();
  // 選んだことはすぐ分かり、内容は消えない。
  await expect(period(page)).toContainText('過去7日間');
  await expect(page.locator('.rows .row').first()).toBeVisible();
  expect(await page.locator('main .bone').count()).toBe(0);
  await expect(page.locator('.load[aria-busy="true"]').first()).toBeVisible();
  held.resolve();
  await settled(page);
});

test('条件を選ぶと、画面全体を描き直す前に、選んだ条件を表示する', async ({ page }) => {
  await open(page, '/?period=2026-11&bots=0');
  const frames = await page.evaluate(async () => {
    const label = () => document.querySelector('.period-button')?.textContent ?? '';
    const seen: string[] = [];
    document.querySelector<HTMLButtonElement>('[aria-label="前の期間"]')?.click();
    for (let count = 0; count < 20; count++) {
      await new Promise(requestAnimationFrame);
      seen.push(`${label()} ${location.search}`);
    }
    return [...new Set(seen)];
  });
  expect(frames).toEqual(['2026年10月 ?period=2026-11&bots=0', '2026年10月 ?period=2026-10&bots=0']);
});

test('期間を続けて動かしても、押した回数だけ動く', async ({ page }) => {
  await open(page, '/?period=2026-11&bots=0');
  for (let count = 0; count < 4; count++) await page.keyboard.press('[');
  await expect(period(page)).toContainText('2026年7月');
  await expect(page).toHaveURL('/?period=2026-07&bots=0');
  await settled(page);
});
