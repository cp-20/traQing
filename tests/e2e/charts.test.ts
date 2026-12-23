import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures';

// 動かしている間に、指しているものの表示が消えたり、最多の表示が変わったりした瞬間を記録する。
const watchTip = (page: Page, chart: string) =>
  page.evaluate((chart) => {
    const flickers: string[] = [];
    Object.assign(window, { flickers });
    const root = [...document.querySelectorAll(chart)].at(-1)?.closest('.panel');
    if (!root) return;
    const peak = root.querySelector('.peak')?.textContent;
    new MutationObserver(() => {
      if (root.querySelectorAll('.tip').length !== 1) flickers.push('表示が消えた');
      if (root.querySelector('.peak')?.textContent !== peak) flickers.push('最多の表示が変わった');
    }).observe(root, { childList: true, subtree: true, characterData: true });
  }, chart);

const flickers = (page: Page) => page.evaluate(() => (window as unknown as { flickers: string[] }).flickers);

test('曜日と時刻の図の上を動かしても、最多の表示は変わらず、指しているマスの表示も途切れない', async ({ page }) => {
  await open(page, '/');
  const peak = page.locator('.heatmap .peak');
  const before = await peak.textContent();
  const [x, y, width, height] = await page.locator('.heatmap-grid').evaluate((element) => {
    const box = element.getBoundingClientRect();
    return [box.x, box.y, box.width, box.height];
  });
  await page.mouse.move((x ?? 0) + 40, (y ?? 0) + 40);
  await expect(page.locator('.heatmap .tip')).toBeVisible();
  // 斜めに1pxずつ動かし、縦と横の両方の隙間を通る。マスの中心だけを触ると、隙間でのちらつきを見落とす。
  await watchTip(page, '.heatmap');
  await page.mouse.move((x ?? 0) + 160, (y ?? 0) + 124, { steps: 120 });
  expect(await flickers(page)).toEqual([]);
  expect(await peak.textContent()).toBe(before);
  // 図を離れたら消す。
  await page.mouse.move((x ?? 0) + (width ?? 0) / 2, (y ?? 0) + (height ?? 0) + 200);
  await expect(page.locator('.heatmap .tip')).toHaveCount(0);
});

test('振り返りの図でも、動かしている間に表示が途切れない', async ({ page }) => {
  await open(page, '/users/Bob/recap/2026');
  for (const chart of ['.recap-plot', '.calendar']) {
    const target = page.locator(chart).last();
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    const [x, y] = [(box?.x ?? 0) + (box?.width ?? 0) * 0.7, (box?.y ?? 0) + (box?.height ?? 0) * 0.3];
    await page.mouse.move(x, y);
    await expect(target.locator('.tip')).toBeVisible();
    await watchTip(page, chart);
    await page.mouse.move(x + 60, y + 24, { steps: 60 });
    expect(await flickers(page)).toEqual([]);
  }
});

test('図の表示は、端のマスを指しても画面からはみ出さない', async ({ page }) => {
  await open(page, '/');
  const viewport = page.viewportSize()?.width ?? 0;
  for (const slot of [24, 47, 0, 23]) {
    await page.locator(`.heatmap [data-at="${slot}"]`).hover();
    const box = await page.locator('.heatmap .tip').boundingBox();
    expect(box?.x ?? -1).toBeGreaterThan(0);
    expect((box?.x ?? 0) + (box?.width ?? Infinity)).toBeLessThan(viewport);
  }
});

test('ユーザーの顔の大きさは件数の順で、押すとその人の画面へ移る', async ({ page }) => {
  await open(page, '/users?period=all');
  const faces = page.locator('.face');
  const widths = await faces.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().width));
  expect(widths.length).toBeGreaterThan(5);
  expect(widths).toEqual(widths.toSorted((a, b) => b - a));
  // 円がつぶれていないこと。
  const ratios = await faces.evaluateAll((items) =>
    items.map((item) => item.getBoundingClientRect().width / item.getBoundingClientRect().height),
  );
  expect(ratios.every((ratio) => Math.abs(ratio - 1) < 0.02)).toBe(true);
  await faces.first().hover();
  await expect(page.locator('.crowd-faces .tip')).toContainText(/\d/);
  const href = await faces.first().getAttribute('href');
  await faces.first().click();
  await expect(page).toHaveURL(href ?? '');
});

test('図の隙間を通っても、指しているものの印と値が消えない', async ({ page }) => {
  await open(page, '/?period=2026-11');
  const heatmap = page.locator('.heatmap-grid');
  await heatmap.scrollIntoViewIfNeeded();
  const [from, to] = [heatmap.locator('[data-at="33"]'), heatmap.locator('[data-at="39"]')];
  const [first, last] = [await from.boundingBox(), await to.boundingBox()];
  if (!first || !last) throw new Error('マスが見つかりません');
  const seen = new Set<string>();
  for (let x = first.x + 1; x < last.x + last.width - 1; x += 1) {
    await page.mouse.move(x, first.y + first.height / 2);
    const { marks, tips } = await heatmap.evaluate((element) => ({
      marks: [...element.querySelectorAll<HTMLElement>('[data-pointed]')].map(({ dataset }) => dataset.at ?? ''),
      tips: element.querySelectorAll('.tip').length,
    }));
    expect(marks).toHaveLength(1);
    expect(tips).toBe(1);
    for (const mark of marks) seen.add(mark);
  }
  expect([...seen]).toEqual(['33', '34', '35', '36', '37', '38', '39']);
  await page.mouse.move(0, 0);
  await expect(heatmap.locator('[data-pointed], .tip')).toHaveCount(0);
  // キーボードで動かしたときも、同じ印が付く。
  await heatmap.focus();
  await page.keyboard.press('ArrowRight');
  await expect(heatmap.locator('[data-pointed]')).toHaveCount(1);
});

test('チャンネルの地図は、増減を色で分け、押すとそのチャンネルへ移る', async ({ page }) => {
  await open(page, '/channels?period=7d');
  const cell = page.locator('a.map-cell[data-direction]').first();
  // どちらがあるかは、テスト用のデータを作った時刻で変わる。同じマスの向きだけを変えて比べる。
  const colors = await cell.evaluate((element: HTMLElement) => {
    const { direction } = element.dataset;
    element.style.setProperty('--heat', '1');
    const [up, down] = ['up', 'down'].map((next) => {
      element.dataset.direction = next;
      return getComputedStyle(element).backgroundColor;
    });
    element.dataset.direction = direction;
    return { up, down };
  });
  expect(colors.up).not.toBe(colors.down);
  await cell.hover();
  await expect(page.locator('.channel-map .tip')).toContainText('#');
  const href = await cell.getAttribute('href');
  await cell.click();
  await expect(page).toHaveURL(href ?? '');
});

test('チャンネルの地図は、広さによらず隙間なく埋まり、件数は途中で切れない', async ({ page }) => {
  await open(page, '/channels?period=all');
  // 本番ではチャンネルが多く、区画が小さくなる。図を縮めて、見出しを省くほど小さい区画を作る。
  for (const width of [1000, 500, 250, 120]) {
    const { gaps, crushed, cut } = await page.locator('.map-roots').evaluate((map: HTMLElement, width) => {
      map.style.width = `${width}px`;
      const area = (element: Element) => element.getBoundingClientRect().width * element.getBoundingClientRect().height;
      const nameOf = (element: Element) => element.closest<HTMLElement>('.map-group')?.dataset.path ?? '';
      const frames = [map, ...map.querySelectorAll('.map-cells')];
      const filled = (frame: Element) =>
        [...frame.children].reduce((total, item) => total + area(item), 0) / area(frame);
      return {
        gaps: frames.filter((frame) => area(frame) > 0 && Math.abs(filled(frame) - 1) > 0.02).map(nameOf),
        // 見出しと余白だけになって、中のマスが見えない区画。
        crushed: [...map.querySelectorAll('.map-group')]
          .filter((group) => area(group.querySelector('.map-cells') ?? group) < (area(group) - 60) * 0.35)
          .map(nameOf),
        cut: [...map.querySelectorAll('small')].filter((count) => count.scrollWidth > count.clientWidth).length,
      };
    }, width);
    expect({ width, gaps, crushed, cut }).toEqual({ width, gaps: [], crushed: [], cut: 0 });
  }
});

test('チャンネルの地図は、階層の中へ入ると順位もその階層だけになり、道のりから戻れる', async ({ page }) => {
  await open(page, '/channels?period=all');
  const total = page.locator('.map-path > strong .sr-only');
  const whole = await total.textContent();
  const group = page.locator('.map-roots > .map-group').first();
  const path = (await group.getAttribute('data-path')) ?? '';
  await group.locator('> .map-label').scrollIntoViewIfNeeded();
  const scrolled = await page.evaluate(() => scrollY);
  await group.locator('> .map-label > span').first().click();
  await expect(page).toHaveURL((url) => url.searchParams.get('in') === path);
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  // 図の中を行き来している間に、画面が先頭へ戻ると場所を見失う。
  expect(await page.evaluate(() => scrollY)).toBe(scrolled);
  await expect(page.locator('.map-path [aria-current]')).toHaveText(path);
  await expect(total).not.toHaveText(whole ?? '');
  const links = await page
    .locator('.rows a[href^="/channels/"]')
    .evaluateAll((items) => items.map((item) => decodeURIComponent(item.getAttribute('href') ?? '')));
  expect(links.length).toBeGreaterThan(1);
  for (const link of links) expect(`${link.split('?')[0]}/`).toContain(`/channels/${path}/`);
  // 地図を出さない2ページ目からも、どの階層の順位かが分かる。
  await open(page, `/channels?period=all&in=${path}&page=2`);
  await expect(page.locator('.crumbs [aria-current]')).toHaveText(path);
  await page.goBack();
  // 読み直しても同じ場所を開く。
  await page.reload();
  await expect(page.locator('.map-path [aria-current]')).toHaveText(path);
  await page.getByRole('link', { name: 'すべてのチャンネル' }).click();
  await expect(page).not.toHaveURL(/in=/);
  await expect(total).toHaveText(whole ?? '');
});

test('並び順を変えると、件数の伸びた順になる', async ({ page }) => {
  await open(page, '/users?period=7d');
  await page.getByRole('radio', { name: '伸びた順' }).check();
  await expect(page).toHaveURL(/sort=rise/);
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(page.locator('.rows .change[data-direction="down"]')).toHaveCount(0);
  // 比べる相手のない全期間では、選べない。
  await open(page, '/users?period=all&sort=rise');
  await expect(page.getByRole('radio', { name: '伸びた順' })).toHaveCount(0);
});

test('タグを押すと、ついている人が分かる', async ({ page }) => {
  await open(page, '/tags');
  await page.locator('.tag-cloud a', { hasText: 'Rust' }).click();
  await expect(page.locator('.members')).toContainText('@alice');
  await page.getByRole('button', { name: '閉じる' }).click();
  await expect(page.locator('.members')).toHaveCount(0);
});

test('曜日と時刻の図は、件数を棒の高さで表す', async ({ page }) => {
  await open(page, '/?period=2026-11');
  const bars = await page.locator('.heatmap-grid [data-at]').evaluateAll((cells) =>
    cells.map((cell) => ({
      height: Number.parseFloat(getComputedStyle(cell, '::before').height),
      share: Number((cell as HTMLElement).style.getPropertyValue('--share')),
      peak: cell.hasAttribute('data-peak'),
    })),
  );
  expect(bars).toHaveLength(168);
  const highest = Math.max(...bars.map(({ height }) => height));
  // 行の高さは割り切れないので、同じ件数でも曜日によって1/64pxだけ違うことがある。
  const peaks = bars.filter(({ peak }) => peak);
  expect(peaks).toHaveLength(1);
  expect(highest - (peaks[0]?.height ?? 0)).toBeLessThan(1);
  for (const { height, share } of bars) expect(Math.abs(height - highest * share)).toBeLessThan(1);
});

test('全期間では、比べる前の期間がない分を詰め、地図は件数の多さで塗り分ける', async ({ page }) => {
  await open(page, '/users/alice?period=all');
  const metric = page.locator('.metric').first();
  await expect(metric.locator('.metric-lifetime')).not.toContainText('全期間');
  // 増減の行を空けたままにすると、件数と順位の間が開く。
  const gap = await metric.evaluate((element) => {
    const bottom = element.querySelector('.digits')?.getBoundingClientRect().bottom ?? 0;
    return (element.querySelector('.metric-lifetime')?.getBoundingClientRect().top ?? 0) - bottom;
  });
  expect(gap).toBeLessThan(10);

  await open(page, '/channels?period=all');
  const colors = await page
    .locator('a.map-cell[data-direction]')
    .evaluateAll((cells) => cells.map((cell) => getComputedStyle(cell).backgroundColor));
  expect(new Set(colors).size).toBeGreaterThan(3);
});
