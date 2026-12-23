import type { Page } from '@playwright/test';
import { expect, open, test } from './fixtures';

// 投稿のスタンプのエフェクトは、本家と同じく回り続けるので除く。
const animations = (page: Page) =>
  page.evaluate(() =>
    document.getAnimations().flatMap((animation) => {
      const { target, pseudoElement } = animation.effect as KeyframeEffect;
      if (target?.closest('.markdown-body')) return [];
      return `${target?.className?.toString() || target?.tagName || ''}${pseudoElement ?? ''}`;
    }),
  );

const settled = (page: Page) => expect.poll(() => animations(page)).toEqual([]);

// 遅れて届いた結果は動かさないので、動きを確かめる前に1度開いて、結果を画面に覚えさせておく。
const rehearse = async (page: Page, act: () => Promise<unknown>, undo: () => Promise<unknown>) => {
  const { href } = new URL(page.url());
  await act();
  await expect(page).not.toHaveURL(href);
  await page.waitForLoadState('networkidle');
  await undo();
  await expect(page).toHaveURL(href);
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await settled(page);
};

test.describe('動きを付けるとき', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('期間を変えると、線・数字・順位が前の状態から動き、最後は正しい位置で止まる', async ({ page }) => {
    await open(page, '/?period=2026-11&bots=0');
    await rehearse(
      page,
      () => page.keyboard.press('['),
      () => page.keyboard.press(']'),
    );
    await page.keyboard.press('[');
    await expect(page).toHaveURL(/2026-10/);
    await expect.poll(async () => (await animations(page)).some((name) => name === 'row')).toBe(true);
    await settled(page);
    const wrong = await page
      .locator('.rows .row, .chart-lines g')
      .evaluateAll((items) =>
        items.filter((item) => item.getAnimations().length > 0 || (item as HTMLElement).style.transform),
      );
    expect(wrong).toHaveLength(0);
    // 桁を送り終えた数字は、読み上げる数と一致し、ずらさずに普通の文字として並ぶ。
    // ずらしたままにすると、段の高さの端数で、数字ごとに上下の位置が変わる。
    for (const count of await page.locator('.rolling').all()) {
      const { digits, spoken, shifted } = await count.evaluate((element) => {
        const items = [...element.querySelectorAll('.digit > span')];
        return {
          digits: items.map((item) => item.textContent).join(''),
          spoken: element.querySelector('.sr-only')?.textContent,
          shifted: items.filter(
            (item) =>
              getComputedStyle(item).transform !== 'none' ||
              item.getBoundingClientRect().top !== items[0]?.getBoundingClientRect().top,
          ).length,
        };
      });
      expect(digits).toBe(spoken);
      expect(shifted).toBe(0);
    }
  });

  // 線を描いている枠の動き。拡大と移動の、始めと終わりを返す。
  const camera = (page: Page) =>
    page.locator('.chart-lines g').evaluateAll((layers) =>
      layers.map((layer) => {
        const frames = (layer.getAnimations()[0]?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];
        const [from, to] = [frames[0], frames.at(-1)].map((frame) => {
          const { a, d, e, f } = new DOMMatrix(String(frame?.transform ?? 'none'));
          return [a, d, e, f].map((value) => Math.round(value * 100) / 100);
        });
        return { ghost: 'ghost' in (layer as SVGGElement).dataset, from, to };
      }),
    );
  const still = [1, 1, 0, 0];
  const choose = async (page: Page, preset: string) => {
    await page.locator('.period-button').click();
    await page.locator('.period-panel').getByRole('button', { name: preset, exact: true }).click();
  };

  test('前の月へ移ると、推移の線は隣の月から流れてきて、前の線は残らない', async ({ page }) => {
    await open(page, '/?period=2026-11&bots=0');
    await rehearse(
      page,
      () => page.keyboard.press('['),
      () => page.keyboard.press(']'),
    );
    await page.keyboard.press('[');
    await expect.poll(async () => (await camera(page)).length, { intervals: [20] }).toBe(2);
    const [next, ghost] = await camera(page);
    // 前の月は左にあるので、左から入り、いまの線は右へ出ていく。
    expect([next?.ghost, next?.to]).toEqual([false, still]);
    expect(next?.from?.[2]).toBeLessThan(-900);
    expect([ghost?.ghost, ghost?.from]).toEqual([true, still]);
    expect(ghost?.to?.[2]).toBeGreaterThan(900);
    await settled(page);
    await expect(page.locator('.chart-lines g')).toHaveCount(1);
  });

  test('期間を広げると、いまの線が縮んで、そのまま続きになる', async ({ page }) => {
    await open(page, '/');
    await rehearse(
      page,
      () => choose(page, '90日間'),
      () => page.goBack(),
    );
    await choose(page, '90日間');
    await expect.poll(async () => (await camera(page))[0]?.from?.[0], { intervals: [20] }).toBeCloseTo(3, 1);
    // 同じ線が2本重なって見えないよう、前の線は重ねない。
    const layers = await camera(page);
    expect(layers.map(({ ghost, to }) => [ghost, to])).toEqual([[false, still]]);
    await settled(page);
  });

  test('続けて期間を変えても、線は見えている場所から動き直し、前の線がたまらない', async ({ page }) => {
    await open(page, '/?period=2026-11&bots=0');
    await rehearse(
      page,
      async () => {
        await page.keyboard.press('[');
        await expect(page).toHaveURL(/2026-10/);
        await page.waitForLoadState('networkidle');
        await page.keyboard.press('[');
        await expect(page).toHaveURL(/2026-09/);
      },
      async () => {
        await page.keyboard.press(']');
        await expect(page).toHaveURL(/2026-10/);
        await page.keyboard.press(']');
      },
    );
    await page.keyboard.press('[');
    await expect.poll(async () => (await camera(page)).length, { intervals: [20] }).toBe(2);
    await page.waitForTimeout(60);
    await page.keyboard.press('[');
    await expect(page).toHaveURL(/2026-09/);
    await expect.poll(async () => (await camera(page))[1]?.from?.[2] ?? 0, { intervals: [20] }).not.toBe(0);
    const layers = await camera(page);
    expect(layers.map(({ ghost }) => ghost)).toEqual([false, true]);
    await settled(page);
    await expect(page.locator('.chart-lines g')).toHaveCount(1);
  });

  test('数えるものを切り替えると、線の形がそのまま変わる', async ({ page }) => {
    await open(page, '/?period=2026-11&bots=0');
    const shapes = () =>
      page
        .locator('.chart-lines path')
        .evaluateAll((paths) =>
          paths.flatMap((path) =>
            path.getAnimations().map(({ effect }) => 'd' in ((effect as KeyframeEffect).getKeyframes()[0] ?? {})),
          ),
        );
    await page.getByRole('radio', { name: 'スタンプ' }).first().click();
    await expect.poll(shapes, { intervals: [20] }).toEqual([true, true, true]);
    await expect(page.locator('.chart-lines g')).toHaveCount(1);
    await settled(page);
  });

  test('続けて並べ替えても、行は目で見えている場所から向きを変え、飛ばない', async ({ page }) => {
    await open(page, '/users?period=2026-11&bots=0');
    await rehearse(
      page,
      () => page.getByRole('radio', { name: '伸びた順' }).check(),
      () => page.getByRole('radio', { name: '多い順' }).check(),
    );
    const jumps = await page.evaluate(async () => {
      const row = () => document.querySelector<HTMLElement>('.rows .row[data-key]:nth-child(3)');
      const key = row()?.dataset.key;
      const top = () => document.querySelector(`.rows [data-key="${key}"]`)?.getBoundingClientRect().top;
      const press = (name: string) =>
        document.querySelector<HTMLInputElement>(`.panel-header input[value="${name}"]`)?.click();
      press('rise');
      let last = top();
      let largest = 0;
      for (let frame = 0; frame < 60; frame++) {
        await new Promise(requestAnimationFrame);
        if (frame === 12) press('count');
        const now = top();
        if (now !== undefined && last !== undefined) largest = Math.max(largest, Math.abs(now - last));
        last = now;
      }
      return largest;
    });
    // 画面の高さ分を1コマで動いたら、動かした意味がない。
    expect(jumps).toBeLessThan(420);
    await settled(page);
  });

  test('枠の中では動かしても、画面をまたいでは動かさない', async ({ page, log }) => {
    await open(page, '/users?period=all');
    await settled(page);
    const seen = await page.evaluate(async () => {
      const names: string[] = [];
      document.querySelectorAll<HTMLElement>('.sky-face')[2]?.click();
      for (let frame = 0; frame < 60; frame++) {
        await new Promise(requestAnimationFrame);
        for (const { effect } of document.getAnimations()) {
          const { target, pseudoElement } = effect as KeyframeEffect;
          // 左の一覧の現在地の印は、枠の中で滑ってよい。
          if (!target?.closest('.sidebar')) names.push(`${target?.className}${pseudoElement ?? ''}`);
        }
      }
      return [...new Set(names)];
    });
    await expect(page).toHaveURL(/\/users\/\w+/);
    expect(seen).toEqual([]);
    expect(log.problems).toEqual([]);
  });

  for (const path of ['/', '/users', '/channels', '/stamps', '/messages', '/groups', '/tags']) {
    test(`${path} で触れただけでは、何も動かさない`, async ({ page }) => {
      await open(page, path);
      await settled(page);
      const kinds = await page.evaluate(() => {
        const found = new Map<string, Element>();
        for (const item of document.querySelectorAll('a, button, label, input, .post, [data-at]')) {
          const name = `${item.tagName} ${item.className} < ${item.parentElement?.className}`;
          if (!found.has(name) && item.checkVisibility({ opacityProperty: true })) found.set(name, item);
        }
        Object.assign(window, { found });
        return [...found.keys()];
      });
      expect(kinds.length).toBeGreaterThan(5);
      const moved: string[] = [];
      for (const kind of kinds) {
        const point = await page.evaluate((name) => {
          const item = (window as unknown as { found: Map<string, Element> }).found.get(name);
          item?.scrollIntoView({ block: 'center' });
          const { left, top, width, height } = item?.getBoundingClientRect() ?? new DOMRect();
          return { x: left + width / 2, y: top + height / 2 };
        }, kind);
        // 触れたときと、離れたときの両方を見る。
        for (const { x, y } of [point, { x: 0, y: 0 }]) {
          await page.mouse.move(x, y);
          const names = await animations(page);
          if (names.length > 0) moved.push(`${path} ${kind}: ${names.join()}`);
        }
      }
      expect(moved).toEqual([]);
    });
  }

  test('チャンネルの地図は、押した区画から広がり、戻ると元の区画まで縮む', async ({ page }) => {
    await open(page, '/channels?period=all');
    const map = page.locator('.map-roots');
    await rehearse(
      page,
      () => map.locator('> .map-group > .map-label > span').first().click(),
      () => page.goBack(),
    );
    const path = await map.locator('> .map-group').first().getAttribute('data-path');
    // 動き始めの見た目を、同じ階層の区画が占めていた広さと比べる。
    const start = () =>
      map.evaluate((element) => {
        const [animation] = element.getAnimations();
        const [first] = (animation?.effect as KeyframeEffect | undefined)?.getKeyframes() ?? [];
        return first && Number(/scale\(([\d.]+)/.exec(String(first.transform))?.[1]);
      });
    const share = await map.evaluate(
      (element) =>
        (element.querySelector('.map-group')?.getBoundingClientRect().width ?? 0) /
        element.getBoundingClientRect().width,
    );
    await map.locator('> .map-group > .map-label > span').first().click();
    await expect.poll(start, { intervals: [50] }).toBeCloseTo(share, 2);
    // 指しているマスが変わって図を描き直しても、動きを打ち切らない。
    await map.evaluate((element) =>
      element.getAnimations()[0]?.addEventListener('cancel', () => element.setAttribute('data-cut', '')),
    );
    const box = await map.boundingBox();
    if (box) await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9);
    await expect(page).toHaveURL((url) => url.searchParams.get('in') === path);
    await settled(page);
    await expect(map).not.toHaveAttribute('data-cut');
    await page.goBack();
    await expect.poll(start, { intervals: [50] }).toBeCloseTo(1 / share, 2);
    await settled(page);
  });

  test('応答が遅いときは、届いた内容を動かさずに替える', async ({ page }) => {
    test.slow();
    // 操作してしばらくたってから動き出すと、何が起きたのか分からない。
    const flows: [string, (page: Page) => Promise<unknown>][] = [
      ['/users?period=2026-11', (page) => page.getByRole('radio', { name: 'つけたスタンプ' }).check()],
      ['/users?period=2026-11', (page) => page.getByRole('radio', { name: '伸びた順' }).check()],
      ['/channels?period=all', (page) => page.locator('.map-label > span').first().click()],
      ['/?period=2026-11', (page) => page.keyboard.press('[')],
      ['/groups', (page) => page.getByRole('radio', { name: '大きい' }).check()],
      ['/playground', (page) => page.locator('.sidebar').getByRole('link', { name: 'グループ' }).click()],
      ['/playground', (page) => page.locator('.sidebar').getByRole('link', { name: 'ユーザー' }).click()],
    ];
    await page.addInitScript(() => {
      const moved: string[] = [];
      Object.assign(window, { moved });
      const note = (item: Element, what: string) => moved.push(`${item.tagName}.${item.className} ${what}`);
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        note(this, 'animate');
        return animate.apply(this, args);
      };
      document.addEventListener('transitionrun', ({ target, propertyName }) => {
        // 前の結果を薄くして待ち、届いたら戻すところは動かしてよい。
        if (propertyName !== 'opacity') note(target as Element, propertyName);
      });
    });
    for (const [path, act] of flows) {
      const released = Promise.withResolvers<void>();
      await open(page, path);
      await settled(page);
      await page.route('**/api/q/**', async (route) => {
        await released.promise;
        await route.continue();
      });
      await act(page);
      const waiting = page.locator('main :is([aria-busy="true"], [aria-label="読み込んでいます"])');
      await expect(waiting.first()).toBeAttached();
      // 操作そのものへの反応 (選んだ印が滑るなど) が終わるまで待つ。
      await page.waitForTimeout(700);
      const before = await page.evaluate(() => (window as unknown as { moved: string[] }).moved.splice(0));
      // 届く前の古い結果を、新しい選択に合わせて動かさない。
      expect({ path, before: before.filter((name) => /row|digit|data-key|chart/.test(name)) }).toEqual({
        path,
        before: [],
      });
      released.resolve();
      await expect(waiting).toHaveCount(0);
      await page.waitForTimeout(200);
      const after = await page.evaluate(() => [...new Set((window as unknown as { moved: string[] }).moved)]);
      expect({ path, after }).toEqual({ path, after: [] });
      await page.unroute('**/api/q/**');
    }
  });

  test('画面が動いている間も、次の操作を受け付ける', async ({ page, log }) => {
    await open(page, '/users?period=all');
    await settled(page);
    await page.locator('.sky-face').first().click();
    await expect(page).toHaveURL(/\/users\/\w+/);
    await page.locator('.sidebar').getByRole('link', { name: 'タグ' }).click({ timeout: 1000 });
    await expect(page).toHaveURL(/\/tags/);
    await expect(page.locator('main h1').first()).toHaveText('タグ');
    expect(log.problems).toEqual([]);
  });

  test('最初の画面は動かさず、そのまま見せる', async ({ page }) => {
    await page.addInitScript(() => {
      const names = new Set<string>();
      Object.assign(window, { names });
      const look = () => {
        for (const { effect } of document.getAnimations()) {
          const target = (effect as KeyframeEffect).target;
          if (target && !target.closest('.markdown-body')) names.add(target.className.toString() || target.tagName);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    for (const path of ['/', '/?period=all', '/users/Bob/recap/2026']) {
      await open(page, path);
      await page.waitForTimeout(600);
      expect(await page.evaluate(() => [...(window as unknown as { names: Set<string> }).names])).toEqual([]);
    }
  });
});

test('動きを減らす設定では、何も動かさずに切り替える', async ({ page }) => {
  await open(page, '/users?period=2026-11&bots=0');
  const seen = new Set<string>();
  const watch = async () => {
    for (let count = 0; count < 5; count++) for (const name of await animations(page)) seen.add(name);
  };
  await page.keyboard.press('[');
  await watch();
  await page.locator('.sidebar').getByRole('radio', { name: 'ダーク' }).check();
  await watch();
  await page.locator('.sky-face').first().click();
  await watch();
  await expect(page).toHaveURL(/\/users\/\w+/);
  await open(page, '/channels?period=all');
  await page.locator('.map-label > span').first().click();
  await watch();
  await expect(page).toHaveURL(/in=/);
  expect([...seen]).toEqual([]);
});
