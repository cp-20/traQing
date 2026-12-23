import { expect, open, test } from './fixtures';

test('下のメニューから、すべての画面へ移れる', async ({ page }) => {
  await open(page, '/');
  const bar = page.locator('.tabbar');
  await expect(page.locator('.sidebar')).toBeHidden();
  await bar.getByRole('link', { name: 'ユーザー' }).tap();
  await expect(page).toHaveURL('/users');
  await bar.getByRole('button', { name: 'メニュー' }).tap();
  const menu = page.locator('.menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('link', { name: '投稿' }).tap();
  await expect(page).toHaveURL('/messages');
  await expect(menu).toBeHidden();
});

test('期間を選ぶ操作は、親指の届く大きさで画面に収まる', async ({ page }) => {
  await open(page, '/');
  await page.locator('.period-button').tap();
  const panel = page.locator('.period-panel');
  await expect(panel).toBeVisible();
  const box = await panel.boundingBox();
  expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(360);
  await panel.getByRole('button', { name: '90日間' }).tap();
  await expect(page.locator('.period-button')).toHaveText('過去90日間');
});

test('押せるものの大きさは、24px四方を下回らない', async ({ page }) => {
  for (const path of ['/', '/users', '/stamps', '/groups', '/users/alice', '/messages']) {
    await open(page, path);
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('button, input, .tabbar a, .rows a, .face, .stamp-wall a, .group-card')].flatMap(
        (element) => {
          // 入力欄は、囲んでいるラベルのどこを押してもよい。
          const { width, height } = (element.closest('label') ?? element).getBoundingClientRect();
          const inText = element.closest('.markdown-body, .calendar');
          return width && !inText && (width < 24 || height < 24)
            ? [`${element.outerHTML.slice(0, 100)} ${width}x${height}`]
            : [];
        },
      ),
    );
    expect(small).toEqual([]);
  }
});

test('狭い画面でも、ランキングの名前に幅を回す', async ({ page }) => {
  for (const path of ['/users', '/users/alice']) {
    await open(page, path);
    const widths = await page
      .locator('.row[data-compare] .target')
      .evaluateAll((targets) => targets.map((target) => target.getBoundingClientRect().width));
    expect(widths.length).toBeGreaterThan(5);
    expect(Math.min(...widths)).toBeGreaterThan(150);
  }
  // 行に操作の欄がある画面でも、名前が読める。
  for (const path of ['/channels', '/subscriptions', '/users/alice/recap/2026']) {
    await open(page, path);
    // 名前の左端から、件数の手前まで。
    const texts = await page
      .locator('.row .target')
      .evaluateAll((targets) =>
        targets.map(
          (target) =>
            target.getBoundingClientRect().right -
            (target.querySelector('.target-text')?.getBoundingClientRect().left ?? 0),
        ),
      );
    expect(texts.length).toBeGreaterThan(3);
    expect([path, Math.min(...texts) > 100]).toEqual([path, true]);
  }
  // 件数と増減は、重ならずに上下へ並ぶ。
  await open(page, '/users/alice');
  const row = page.locator('.row[data-compare]').first();
  const [count, change] = [await row.locator('.count').boundingBox(), await row.locator('.change').boundingBox()];
  expect((count?.y ?? 0) + (count?.height ?? 0)).toBeLessThanOrEqual((change?.y ?? 0) + 1);
});

test('狭い画面では、多すぎる所属グループを件数だけにして、グラフを近くに置く', async ({ page }) => {
  await open(page, '/users/alice');
  await expect(page.locator('.profile .chip[href^="/groups/"]:visible')).toHaveCount(0);
  expect((await page.locator('.activity').boundingBox())?.y).toBeLessThan(330);
  await page.getByRole('button', { name: 'グループ42件をすべて表示' }).click();
  await expect(page.locator('.profile .chip[href^="/groups/"]:visible')).toHaveCount(42);
});

test('指標の見出しは、枠からはみ出さない', async ({ page }) => {
  await open(page, '/users/alice');
  const [panel, last] = [page.locator('.activity .panel').first(), page.locator('.metric-label').last()];
  const right = async (target: typeof last) => {
    const box = await target.boundingBox();
    return (box?.x ?? 0) + (box?.width ?? Infinity);
  };
  const text = await last.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(text).toBeLessThanOrEqual(0);
  expect(await right(last)).toBeLessThan((await right(panel)) - 8);
});

test('狭い画面では、長い名前を2行まで折り返し、行の高さは変えない', async ({ page }) => {
  await open(page, '/channels/event/hackathon_2026_winter/チーム17の開発と進捗の記録/random?period=all');
  const row = page.locator('.row', { hasText: 'a-very-long-stamp-name-for-layout' });
  const name = row.locator('.lone-name');
  expect(await name.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
  expect((await name.boundingBox())?.height).toBeGreaterThan(30);
  const heights = await page
    .locator('.row')
    .evaluateAll((rows) => rows.map((element) => element.getBoundingClientRect().height));
  expect(Math.max(...heights)).toBeLessThanOrEqual(48);
});
