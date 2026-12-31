import { expect, open, test, traq } from './fixtures';

test('通知の設定を変えると、traQに反映し、画面を移っても残る', async ({ page }) => {
  await open(page, '/subscriptions?period=all');
  const row = page.locator('.rows .row', { hasText: '#gps/times/carol' });
  const covered = page.locator('.coverage');
  const before = await covered.textContent();
  await row.getByRole('radio', { name: '通知', exact: true }).check();
  await expect(row.getByRole('radio', { name: '通知', exact: true })).toBeChecked();
  await expect(covered).not.toHaveText(before ?? '');
  const id = Object.entries(await traq.subscriptions()).find(([, level]) => level === 2 && level)?.[0];
  expect(id).toBeTruthy();
  expect(Object.values(await traq.subscriptions()).filter((level) => level === 2)).toHaveLength(2);

  await page.getByRole('radio', { name: '通知', exact: true }).first().check();
  await expect(page.locator('.rows .row')).toHaveCount(2);
  await page.locator('.sidebar').getByRole('link', { name: 'タグ' }).click();
  await expect(page.locator('main h1').first()).toHaveText('タグ');
  await page.locator('.sidebar').getByRole('link', { name: '通知管理' }).click();
  await expect(row.getByRole('radio', { name: '通知', exact: true })).toBeChecked();

  await row.getByRole('radio', { name: 'なし' }).check();
  await expect
    .poll(async () => Object.values(await traq.subscriptions()).filter((level) => level === 2).length)
    .toBe(1);
  await expect(covered).toHaveText(before ?? '');
});

test('通知の設定に失敗したら、元の表示に戻して知らせる', async ({ page }) => {
  await open(page, '/subscriptions?period=all');
  await page.route('**/api/subscriptions/*', (route) => route.fulfill({ status: 502 }));
  const row = page.locator('.rows .row', { hasText: '#gps/times/Bob' });
  await row.getByRole('radio', { name: '通知', exact: true }).click();
  await expect(row.getByRole('alert')).toHaveText('変更できませんでした');
  await expect(row.getByRole('radio', { name: 'なし' })).toBeChecked();
});

test('プレイグラウンドのコードを実行すると、画面と同じ結果になる', async ({ page }) => {
  await open(page, '/playground');
  await page.getByLabel('まとめ方').selectOption({ label: 'ユーザー' });
  await page.getByLabel('1ページの件数').selectOption('10');
  await page.getByRole('combobox', { name: 'チャンネルを検索' }).fill('general');
  await page.locator('.field').getByRole('option', { name: 'general' }).click();
  await expect(page.getByRole('button', { name: 'チャンネルの条件を解除' })).toContainText('general');
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  const cells = await page.locator('.table tbody td.number').allTextContents();
  expect(cells.length).toBeGreaterThan(3);
  const code = await page.locator('.code code').textContent();
  const rows = (await page.evaluate(
    (source) => new Function(`return (async () => { ${source.replace('console.log(result)', 'return result')} })()`)(),
    code ?? '',
  )) as { count: number }[];
  expect(rows.map(({ count }) => count)).toEqual(cells.map((cell) => Number(cell.replaceAll(',', ''))));

  // 条件はURLに残る。
  await page.reload();
  await expect(page.getByLabel('まとめ方')).toHaveValue('user');
});

test('コードをコピーできる', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '/playground');
  await page.getByRole('button', { name: /コピー/ }).click();
  await expect(page.getByRole('button', { name: /コピーしました/ })).toBeVisible();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text.replaceAll('\r\n', '\n')).toBe(await page.locator('.code code').textContent());
});

test('振り返りで、スタンプの並びと投稿を切り替えられる', async ({ page }) => {
  await open(page, '/users/Bob/recap/2026');
  await expect(page.locator('.recap-rank').first()).toHaveText(/\d+位/);
  // 下の文字が長い時刻でも、棒の幅と間隔は変わらない。
  const widths = await page
    .locator('.recap-bars')
    .evaluateAll((charts) =>
      charts.map((chart) => [...chart.querySelectorAll('i')].map((bar) => bar.getBoundingClientRect().width)),
    );
  expect(widths.map((bars) => Math.max(...bars) - Math.min(...bars) < 0.1)).toEqual([true, true]);
  await page.getByRole('radio', { name: '人より多い' }).check();
  await expect(page.locator('.row-action', { hasText: /[\d.]+倍/ }).first()).toBeVisible();
  // 棒の長さも倍率で決まり、1位より長い棒はない。
  const lists = await page.locator('.rows', { has: page.locator('.row-action') }).evaluateAll((elements) =>
    elements.map((list) =>
      [...list.querySelectorAll<HTMLElement>('.row')].map((row) => ({
        share: Number(row.style.getPropertyValue('--share')),
        ratio: Number.parseFloat(row.querySelector('.row-action')?.textContent?.match(/[\d.]+/)?.[0] ?? ''),
      })),
    ),
  );
  expect(lists).toHaveLength(2);
  for (const rows of lists) {
    const top = rows[0]?.ratio ?? 0;
    expect(rows[0]?.share).toBe(1);
    for (const { share, ratio } of rows) {
      expect(share).toBeLessThanOrEqual(1);
      expect(Math.abs(share * top - ratio)).toBeLessThan(0.11);
    }
  }

  const posts = page.locator('.section', { has: page.locator('.posts') });
  await posts.locator('.expand').click();
  expect(await posts.locator('.post').count()).toBeGreaterThan(6);
  await posts.getByTitle(':iine:').first().click();
  await expect(posts.getByTitle(':iine:').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(posts.locator('.post').first()).toBeVisible();

  await page.getByRole('link', { name: '2025年の振り返り' }).click();
  await expect(page.locator('main h1').first()).toHaveText('2025年の振り返り');
  await expect(page.getByRole('link', { name: '2026年の振り返り' })).toBeVisible();
});

test('振り返りのカレンダーは、矢印キーで1日や1週間ずつ動ける', async ({ page }) => {
  await open(page, '/users/Bob/recap/2026');
  const calendar = page.locator('.calendar');
  // キーボードで入ると、最も多い日から始まる。
  await page.locator('main').focus();
  while (!(await calendar.evaluate((element) => element === document.activeElement))) await page.keyboard.press('Tab');
  const day = async () =>
    (await calendar.locator('.tip span').textContent())
      ?.match(/(\d+)月(\d+)日/)
      ?.slice(1)
      .map(Number);
  const [month = 0, date = 0] = (await day()) ?? [];
  const after = (days: number) => {
    const next = new Date(Date.UTC(2026, month - 1, date + days));
    return [next.getUTCMonth() + 1, next.getUTCDate()];
  };
  await page.keyboard.press('ArrowLeft');
  expect(await day()).toEqual(after(-7));
  await page.keyboard.press('ArrowUp');
  expect(await day()).toEqual(after(-8));
  await page.keyboard.press('Escape');
  await expect(calendar.locator('.tip')).toHaveCount(0);
});

test('ユーザーの画面で、集計するものを切り替えられる', async ({ page }) => {
  await open(page, '/users/alice');
  const metric = page.locator('.activity [role="radio"], .activity input[type="radio"]');
  expect(await metric.count()).toBeGreaterThan(1);
  await metric.nth(1).check();
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(metric.nth(1)).toBeChecked();
});

test('グループの画面から、参加者の画面へ移れる', async ({ page }) => {
  await open(page, '/groups');
  await page
    .getByRole('link', { name: /^@SysAd / })
    .first()
    .click();
  await expect(page).toHaveURL('/groups/SysAd');
  await page.locator('main a', { hasText: '@Bob' }).first().click();
  await expect(page).toHaveURL('/users/Bob');
});
