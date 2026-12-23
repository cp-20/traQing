import type { Locator } from '@playwright/test';
import { expect, open, test, traq } from './fixtures';

// 実際のtraQのデータで崩れた並びを、同じ形のデータで確かめる。

const top = async (locator: Locator) => Math.round((await locator.boundingBox())?.y ?? Number.NaN);

test('所属グループが多くても、新しい順に一部だけを出し、グラフを押し下げない', async ({ page, log }) => {
  await open(page, '/users/alice');
  const chips = page.locator('.profile .chip[href^="/groups/"]');
  await expect(chips).toHaveCount(4);
  await expect(chips.first()).toHaveText('@hackathon_チーム40');
  // 1行に収め、グラフを見出しのすぐ下に置く。
  expect(new Set(await chips.evaluateAll((items) => items.map((item) => (item as HTMLElement).offsetTop))).size).toBe(
    1,
  );
  expect(await top(page.locator('.activity'))).toBeLessThan(300);

  await page.getByRole('button', { name: 'グループ42件をすべて表示' }).click();
  await expect(chips).toHaveCount(42);
  await expect(chips.last()).toHaveText('@23B');
  await page.getByRole('button', { name: '折りたたむ' }).click();
  await expect(chips).toHaveCount(4);
  expect(log.problems).toEqual([]);
});

test('投稿のカードは中身どおりの高さで順位の順に詰め、画像が届いても動かさない', async ({ page }) => {
  // 画像が届く前と後を比べるため、幅を変えて測り終えるまで届かないようにする。
  const { promise: measured, resolve: release } = Promise.withResolvers<void>();
  await page.route(/\/api\/files\//, async (route) => {
    await measured;
    await route.continue();
  });
  await page.goto('/messages', { waitUntil: 'domcontentloaded' });
  const cards = page.locator('.post');
  // 画像・動画・音声・引用・長い文章・表・SVGが混ざっている。
  await expect(cards.nth(8)).toBeVisible();
  const measure = () =>
    cards.evaluateAll((items) =>
      items.map((item) => {
        const { left, top, right, bottom, width } = item.getBoundingClientRect();
        const bottomOf = (selector: string) => item.querySelector(selector)?.getBoundingClientRect().bottom ?? 0;
        const parts = [...(item.querySelector('.post-body')?.children ?? [])].map((part) =>
          part.getBoundingClientRect(),
        );
        return {
          left: Math.round(left),
          top: Math.round(top),
          width: Math.round(width),
          bottom: Math.round(bottom),
          inside: parts.every((part) => part.right <= right + 1 && part.height >= 24),
          // 中身の下に空きを残さない。
          blank: Math.round(bottomOf('.post-body') - Math.max(...parts.map((part) => part.bottom))),
          foot: Math.round(bottom - bottomOf('.message-stamps')),
        };
      }),
    );
  const sizes = [
    [1440, 2],
    [1100, 2],
    [600, 1],
    [360, 1],
  ] as const;
  const before: unknown[] = [];
  for (const [width, columns] of sizes) {
    await page.setViewportSize({ width, height: 900 });
    const boxes = await measure();
    before.push(boxes);
    expect(new Set(boxes.map((box) => box.width)).size).toBe(1);
    expect(new Set(boxes.map((box) => box.foot)).size).toBe(1);
    expect(boxes.filter((box) => !box.inside || box.blank > 1)).toEqual([]);
    expect(boxes.map(({ top }) => top)).toEqual(boxes.map(({ top }) => top).toSorted((a, b) => a - b));
    const lanes = [...Map.groupBy(boxes, ({ left }) => left).values()];
    expect(lanes).toHaveLength(columns);
    const gaps = lanes.flatMap((lane) => lane.slice(1).map((box, index) => box.top - (lane[index]?.bottom ?? 0)));
    const usual = columns === 2 ? 20 : 12;
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(usual - 1);
    // 高さの見積もりが外れた分だけ、広くなることがある。
    expect(Math.max(...gaps)).toBeLessThan(columns === 2 ? 100 : usual + 2);
  }
  release();
  for (const [index, [width]] of sizes.entries()) {
    await page.setViewportSize({ width, height: 900 });
    for (const card of await cards.all()) await card.scrollIntoViewIfNeeded();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => scrollTo(0, 0));
    expect(await measure()).toEqual(before[index]);
  }
});

test('サムネイルのないSVGも、元の縦横比の枠に出す', async ({ page }) => {
  const { posts } = await traq.world();
  await open(page, '/messages');
  const image = page
    .locator('.post', { has: page.locator(`.post-link[href$="${posts.vector}"]`) })
    .locator('.file-image');
  const box = await image.boundingBox();
  expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(320 / 480, 2);
});

test('チャンネルの順位には、よく話している人の顔を、名前や件数に重ねずに並べる', async ({ page }) => {
  for (const [path, widths] of [
    ['/', [1440, 1280, 1024, 820, 390, 360]],
    ['/channels?period=all', [1440, 1100, 820, 390, 360]],
    ['/stamps/iine', [1440, 1280, 390]],
  ] as const) {
    await open(page, path);
    await expect(page.locator('.row-people .avatar').first()).toBeVisible();
    // 顔の数を減らしても、「+N」と合わせた人数は変わらない。
    const totals = new Map<string, number>();
    let rest = 0;
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const rows = await page.locator('.row[data-people]').evaluateAll((items) =>
        items.map((row) => {
          const box = (selector: string) => row.querySelector(selector)?.getBoundingClientRect();
          const shown = (selector: string) =>
            [...row.querySelectorAll<HTMLElement>(selector)].filter((item) => item.getClientRects().length > 0);
          const [target, last] = [box('.target'), shown('.faces > *').at(-1)?.getBoundingClientRect()];
          const more = shown('.face-more').map((item) => ({
            count: Number(item.textContent?.replace(/[+,]/g, '')),
            // 2桁までは丸にし、顔と同じくらいの大きさにする。
            bigger: item.offsetHeight - (shown('.avatar')[0]?.offsetHeight ?? 0),
            long: item.offsetWidth - item.offsetHeight,
            cut: item.scrollWidth > item.clientWidth,
          }));
          return {
            name: row.querySelector('.shortened-path')?.textContent,
            people: shown('.avatar').length,
            more,
            over: (last?.right ?? Infinity) - (target?.right ?? 0),
            outside: (last?.bottom ?? Infinity) - row.getBoundingClientRect().bottom,
            // 名前の枠の下端は、gやjの下に出る部分の下端。顔の縁取りの広がりも、顔に含めて数える。
            clear: Math.min(
              ...shown('.avatar').map((face) => {
                const [, y = 0, blur = 0, spread = 0] =
                  getComputedStyle(face)
                    .boxShadow.replace(/^\w+\([^)]*\)/, '')
                    .match(/-?[\d.]+(?=px)/g)
                    ?.map(Number) ?? [];
                const name = box('.shortened-path');
                const top = face.getBoundingClientRect().top - blur - spread + Math.min(0, y);
                return (name?.right ?? 0) > face.getBoundingClientRect().left
                  ? top - (name?.bottom ?? Infinity)
                  : Infinity;
              }),
            ),
          };
        }),
      );
      expect(rows.length, `${path} ${width}`).toBeGreaterThan(2);
      for (const { name = '', people, more, over, outside, clear } of rows) {
        const place = `${path} ${width} ${name}`;
        expect(name, place).toMatch(/^#/);
        expect(people, place).toBeGreaterThan(0);
        expect(over, place).toBeLessThanOrEqual(0.5);
        expect(outside, place).toBeLessThan(-1);
        expect(more.length, place).toBeLessThanOrEqual(1);
        for (const { count, bigger, long, cut } of more) {
          expect(cut, place).toBe(false);
          expect(bigger, place).toBeGreaterThanOrEqual(0);
          expect(bigger, place).toBeLessThanOrEqual(2);
          expect(count < 100 ? long : Math.min(long, 0), place).toBe(0);
        }
        const total = people + (more[0]?.count ?? 0);
        expect(total, place).toBe(totals.get(name ?? '') ?? total);
        totals.set(name ?? '', total);
        rest += more.length;
        // 名前と顔がくっついて見えないだけの間を空ける。スマホは行が詰まって見えやすいので、広めにする。
        expect(clear, place).toBeGreaterThanOrEqual(width < 768 ? 3 : 1.5);
      }
    }
    expect(rest, path).toBeGreaterThan(0);
  }
  // 1人の記録に絞ったときは、いつも同じ人になるので出さない。
  await open(page, '/users/alice');
  await expect(page.locator('.shortened-path').first()).toBeVisible();
  await expect(page.locator('.row-people')).toHaveCount(0);
});

test('グループとタグの札は、低く揃えて詰め、名前と顔が枠からはみ出さない', async ({ page }) => {
  for (const [width, height] of [
    [1440, 80],
    [700, 52],
    [360, 52],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/groups?sort=size', '/tags']) {
      await open(page, path);
      const cards = await page.locator('.card').evaluateAll((items) =>
        items.map((item) => {
          const card = item.getBoundingClientRect();
          const parts = [...item.querySelectorAll('strong, .faces > span, .card-more')]
            .map((part) => part.getBoundingClientRect())
            .filter((part) => part.width > 0);
          const [name, ...faces] = parts;
          return {
            height: card.height,
            inside: parts.every((part) => part.left >= card.left + 12 && part.right <= card.right - 12),
            // 名前と顔は、重ならない。
            apart: faces.every((face) => face.top >= (name?.bottom ?? 0) || face.left >= (name?.right ?? 0)),
          };
        }),
      );
      expect(cards.length).toBeGreaterThan(4);
      for (const card of cards)
        expect({ path, width, ...card }).toEqual({ path, width, height, inside: true, apart: true });
    }
  }
  // traQと同じく、グループの名前は@から始める。
  await open(page, '/groups');
  const names = await page.locator('.card strong').allTextContents();
  expect(names.filter((name) => !name.startsWith('@'))).toEqual([]);
  await open(page, '/groups/SysAd');
  await expect(page.locator('main h1')).toHaveText('@SysAd');
});

test('検索の候補は、幅が足りていれば略さず、種類が違っても名前の左端を揃える', async ({ page }) => {
  await open(page, '/');
  await page.keyboard.press('/');
  await page.keyboard.type('a');
  await expect(page.locator('.search-dialog .shortened-path').first()).toBeVisible();
  const hits = await page.locator('.search-dialog [role="option"]').evaluateAll((options) =>
    options.map((option) => {
      const path = option.querySelector<HTMLElement>('.shortened-path');
      // 略さないときの幅を測る。どのチャンネルが候補に出るかは件数で変わり、入りきらない長さのものもある。
      const whole = document.createElement('span');
      whole.style.cssText = 'position: absolute; width: max-content; white-space: nowrap';
      whole.textContent = path?.title ?? '';
      path?.append(whole);
      const { width } = whole.getBoundingClientRect();
      whole.remove();
      return {
        left: option.querySelector('.target-text')?.getBoundingClientRect().left,
        // 要る幅は多めに見積もるので、1割までの余りは入りきらないものとして扱う。
        roomy: (path?.clientWidth ?? 0) > width * 1.1,
        cut: [...(path?.querySelectorAll('i') ?? [])].filter((part) => part.getBoundingClientRect().width < 1).length,
        kind: option.querySelector('.search-type')?.textContent,
      };
    }),
  );
  expect(new Set(hits.map(({ kind }) => kind)).size).toBeGreaterThan(2);
  expect(new Set(hits.map(({ left }) => left)).size).toBe(1);
  expect(hits.filter(({ cut, roomy }) => cut > 0 && roomy)).toEqual([]);
});

test('チャンネルの階層は、入りきらない分だけ上から略し、末尾の名前を残す', async ({ page }) => {
  await open(page, '/users/alice');
  const measure = () =>
    page.locator('.shortened-path').evaluateAll((elements) =>
      elements.map((element) => {
        const widthOf = (part: Element) => part.getBoundingClientRect().width;
        const [above] = element.querySelectorAll(':scope > span > span');
        const rests = [...element.querySelectorAll('i')];
        const last = element.querySelector('bdi');
        const shown = [...(above ? [above] : []), ...rests].map((part) => {
          const [width, whole] = [widthOf(part), part.scrollWidth];
          return width < 1 ? 'なし' : width > whole - 1 ? 'すべて' : `途中 ${width}/${whole}`;
        });
        return {
          path: element.getAttribute('title'),
          text: `#${element.textContent?.replace('#', '')}`,
          above: above ? shown[0] : undefined,
          rests: above ? shown.slice(1) : shown,
          cut: (last?.scrollWidth ?? 0) > (last?.clientWidth ?? 0),
          // 左端は、上に並ぶ名前と揃う。
          aligned:
            !element.closest('.target-text') ||
            element.getBoundingClientRect().left ===
              element.closest('.target-text')?.firstElementChild?.getBoundingClientRect().left,
        };
      }),
    );
  const states = new Set<string>();
  for (const width of [1440, 1280, 1100, 900, 700, 420, 360, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const { path, text, above, rests, cut, aligned } of await measure()) {
      const place = `${width} ${path} ${above} ${rests}`;
      // 略しても、文字そのものは残り、読み上げや検索で使える。
      expect(text, place).toBe(path ?? '');
      expect(aligned, place).toBe(true);
      expect([above, ...rests].join(), place).not.toContain('途中');
      // 下の階層を略すのは、上の階層をすべて略した後。
      expect(rests.lastIndexOf('なし'), place).toBeLessThan(
        rests.includes('すべて') ? rests.indexOf('すべて') : Infinity,
      );
      // 末尾の名前を切るのは、ほかに略すものがなくなってから。
      if (cut && above) expect(above, place).toBe('なし');
      states.add(above === 'なし' ? '末尾だけ' : rests.includes('なし') ? '略す' : 'すべて');
    }
  }
  expect([...states].toSorted()).toEqual(['すべて', '末尾だけ', '略す'].toSorted());
});

test('列の多い表は、見出しを折り返さずに横へスクロールする', async ({ page }) => {
  const { posts } = await traq.world();
  await open(page, '/messages');
  const table = page.locator('.post', { has: page.locator(`.post-link[href$="${posts.table}"]`) }).locator('table');
  await table.scrollIntoViewIfNeeded();
  const heights = await table
    .locator('th, td')
    .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().height));
  expect(heights).toHaveLength(18);
  expect(Math.max(...heights)).toBeLessThan(45);
  const [scroll, client] = await table.evaluate((element) => [element.scrollWidth, element.clientWidth]);
  expect(scroll).toBeGreaterThan(client ?? 0);
});

test('アイコンは、小さくても見える大きさと太さで、欠けずに描く', async ({ page }) => {
  const seen = new Map<string, unknown>();
  for (const path of [
    '/',
    '/users/alice',
    '/channels',
    '/messages',
    '/groups',
    '/users/Bob/recap/2026',
    '/subscriptions',
    '/playground',
  ]) {
    await open(page, path);
    const icons = await page.locator('svg.icon').evaluateAll((elements) =>
      (elements as SVGSVGElement[])
        // 画面の幅によって出さないものは、大きさが0になる。
        .filter((element) => element.clientWidth > 0)
        .map((element) => {
          const unit = element.clientWidth / element.viewBox.baseVal.width;
          const boxes = [...element.querySelectorAll('path')].map((drawn) => {
            const { x, y, width, height } = drawn.getBBox();
            const half = getComputedStyle(drawn).stroke === 'none' ? 0 : drawn.getAttribute('stroke-width');
            return {
              left: x - Number(half) / 2,
              top: y - Number(half) / 2,
              right: x + width + Number(half) / 2,
              bottom: y + height + Number(half) / 2,
            };
          });
          const [left, top] = [Math.min(...boxes.map((box) => box.left)), Math.min(...boxes.map((box) => box.top))];
          const [right, bottom] = [
            Math.max(...boxes.map((box) => box.right)),
            Math.max(...boxes.map((box) => box.bottom)),
          ];
          const lines = [...element.querySelectorAll('path[stroke]')].map(
            (drawn) => Number(drawn.getAttribute('stroke-width')) * unit,
          );
          return {
            path: [...element.querySelectorAll('path')].map((drawn) => drawn.getAttribute('d')).join(),
            thin: lines.some((line) => line < 1.5),
            small: Math.max(right - left, bottom - top) / element.viewBox.baseVal.width < 0.6,
            cut:
              Math.min(left, top) < 0 ||
              Math.max(right, bottom) > element.viewBox.baseVal.width ||
              getComputedStyle(element).borderRadius !== '0px',
          };
        }),
    );
    for (const icon of icons) seen.set(icon.path, icon);
  }
  expect(seen.size).toBeGreaterThan(25);
  expect([...seen.values()].filter((icon) => Object.values(icon as object).includes(true))).toEqual([]);
});
