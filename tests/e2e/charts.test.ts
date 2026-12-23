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

test('ユーザーは、学年ごとの列に件数の高さで浮かべ、学年を押すとその学年だけになる', async ({ page }) => {
  await open(page, '/users?period=all&bots=1');
  const faces = page.locator('.sky-face');
  await expect(faces).toHaveCount(14);
  expect(await page.locator('.sky-column > strong').allTextContents()).toEqual(['@24B', '@23B', 'その他', 'Bot']);
  // 表示名は自由に変えられるので、IDを添えて誰なのかを分かるようにする。
  const names = await page.locator('.sky-face > b').allTextContents();
  expect(names).toHaveLength(14);
  expect(names.filter((name) => !/^@[\w-]+$/.test(name))).toEqual([]);
  // 顔と名前は、ほかの顔に隠れない。
  const hidden = await faces.evaluateAll((items) => {
    const boxes = items.map((item) => {
      const { left, top, width } = item.getBoundingClientRect();
      const name = item.querySelector('b')?.getBoundingClientRect();
      return { x: left + width / 2, y: top + width / 2, radius: width / 2, name };
    });
    return boxes.flatMap((one, index) =>
      boxes.filter(
        ({ x, y, radius, name }, other) =>
          other !== index &&
          (Math.hypot(one.x - x, one.y - y) < one.radius + radius - 1 ||
            (name !== undefined &&
              Math.hypot(
                Math.max(name.left - one.x, 0, one.x - name.right),
                Math.max(name.top - one.y, 0, one.y - name.bottom),
              ) <
                one.radius - 1)),
      ),
    ).length;
  });
  expect(hidden).toBe(0);
  await faces.first().hover();
  await expect(page.locator('.sky .tip')).toContainText(/@[\w-]+[\d,]+/);

  await page.locator('.sky-column', { hasText: '@23B' }).locator('strong').click();
  await expect(page).toHaveURL((url) => url.searchParams.get('in') === '@23B');
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(faces).toHaveCount(5);
  await expect(page.locator('.sky-column > strong')).toHaveCount(0);
  await expect(page.locator('.rows .row')).toHaveCount(5);
  // 学年そのものの画面へも行ける。
  await expect(page.locator('.crumbs [aria-current]')).toHaveAttribute('href', /^\/groups\/23B/);
  const href = await faces.first().getAttribute('href');
  await faces.first().click();
  await expect(page).toHaveURL(href ?? '');
});

test('スタンプは日ごとに積もらせ、使われた数を大きさで表し、押すとその日のそのスタンプを開く', async ({ page }) => {
  await open(page, '/stamps');
  const days = page.locator('.trend-dates > button');
  await expect(days).toHaveCount(30);
  const stamps = page.locator('.pile > a');
  const { blocks, ground } = await page.locator('.pile').evaluate((pile) => {
    const rect = (element: Element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    return {
      ground: rect(pile),
      blocks: [...pile.querySelectorAll('a')].map((item) => ({
        ...rect(item),
        image: rect(item.querySelector('img') ?? item),
        count: Number(/([\d,]+)件$/.exec(item.getAttribute('aria-label') ?? '')?.[1]?.replaceAll(',', '')),
      })),
    };
  });
  expect(blocks.length).toBeGreaterThan(10);
  const outside = (inner: typeof ground, outer: typeof ground) =>
    inner.left < outer.left - 1 ||
    inner.right > outer.right + 1 ||
    inner.top < outer.top - 1 ||
    inner.bottom > outer.bottom + 1;
  expect(blocks.filter((block) => outside(block, ground) || outside(block.image, block))).toEqual([]);
  const overlapping = blocks.filter((a, index) =>
    blocks
      .slice(index + 1)
      .some(
        (b) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
          Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
      ),
  );
  expect(overlapping).toEqual([]);
  const sides = blocks.toSorted((a, b) => b.count - a.count).map(({ left, right }) => Math.round(right - left));
  expect(sides).toEqual(sides.toSorted((a, b) => b - a));
  expect(sides[0]).toBeGreaterThan((sides.at(-1) ?? Infinity) * 1.3);

  const first = stamps.first();
  const label = (await first.getAttribute('aria-label')) ?? '';
  await first.hover();
  await expect(page.locator('.trend .tip')).toContainText(/^:[\w-]+:\d/);
  expect(label.split(' ')[1]).toBe(await page.locator('.trend .tip > span').first().textContent());
  // 図で見つけた日の使われ方を、そのまま見られる。
  await first.click();
  await expect(page).toHaveURL(({ pathname, searchParams }) => {
    const [, month, date] = (searchParams.get('period') ?? '').split('-').map(Number);
    return pathname.startsWith('/stamps/') && `${month}/${date}` === label.split(' ')[0];
  });
  await page.goBack();
  await expect(days).toHaveCount(30);

  const day = days.nth(20);
  const date = await day.textContent();
  await day.click();
  await expect(page).toHaveURL((url) => /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('period') ?? ''));
  const [, month, date2] = (new URL(page.url()).searchParams.get('period') ?? '').split('-').map(Number);
  expect(`${month}/${date2}`).toBe(date);
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(days).toHaveCount(0);

  await expect(page.locator('.rows .row-people .avatar').first()).toBeVisible();
  await page.getByRole('radio', { name: '新しい' }).check();
  await expect(page).toHaveURL(/by=new/);
});

test('新しいスタンプは、作った人が風船のように持ち、よく使われているものほど高く上がる', async ({ page }) => {
  await open(page, '/stamps?by=new');
  const balloons = page.locator('.balloon');
  await expect(balloons).toHaveCount(6);
  await expect(page.locator('.balloon-holder')).toHaveCount(4);
  await expect(page.locator('.figure-header strong')).toContainText('6個');
  const { places, strings } = await page.locator('.balloons').evaluate((figure) => {
    const places = [...figure.querySelectorAll('.balloon')].map((item) => {
      const { left, width, top, bottom } = item.getBoundingClientRect();
      return {
        x: left + width / 2,
        top,
        bottom,
        count: Number(/([\d,]+)件/.exec(item.getAttribute('aria-label') ?? '')?.[1]),
      };
    });
    // 紐の両端が、画面のどこにあるか。
    const strings = [...figure.querySelectorAll<SVGPathElement>('.balloon-strings[data-shape="wide"] > path')].map(
      (path) => {
        const matrix = path.getScreenCTM();
        const at = (length: number) => path.getPointAtLength(length).matrixTransform(matrix ?? undefined);
        const [from, to] = [at(0), at(path.getTotalLength())];
        return { from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y } };
      },
    );
    return { places, strings };
  });
  const order = places.toSorted((a, b) => b.count - a.count).map(({ bottom }) => Math.round(bottom));
  expect(order[0]).toBeLessThan((order.at(-1) ?? 0) - 100);
  const holders = await page.locator('.balloon-holder > .avatar').evaluateAll((faces) =>
    faces.map((face) => {
      const { left, width, top } = face.getBoundingClientRect();
      return { x: left + width / 2, top };
    }),
  );
  // 紐は、持っている人の顔の上から、それぞれのスタンプの下まで届く。
  strings.forEach(({ from, to }, index) => {
    const place = places[index];
    expect(Math.abs(to.x - (place?.x ?? 0))).toBeLessThan(2);
    expect(Math.abs(to.y - (place?.bottom ?? 0))).toBeLessThan(2);
    expect(Math.min(...holders.map(({ x, top }) => Math.hypot(from.x - x, from.y - top)))).toBeLessThan(6);
  });
  await balloons.first().hover();
  await expect(page.locator('.balloons .tip')).toContainText(/^:[\w-]+:[\d,]+@\w+が作成$/);

  // 作られたスタンプがない期間では、そのことだけを伝える。
  await open(page, '/stamps?by=new&period=2026-01-01&bots=0');
  await expect(page.locator('.panel')).toHaveCount(1);
  await expect(page.locator('.balloon, .stamp-wall')).toHaveCount(0);
});

test('図の中のものを指しても、離れたところの見た目は変わらない', async ({ page }) => {
  // 周りを暗くすると、動かすたびに画面全体がちらつく。
  for (const [path, item, away] of [
    ['/stamps', '.pile > a', '.trend-dates > :nth-child(20)'],
    ['/groups?sort=size', '.desk[data-key="graphics"] .seat', '.desk:last-of-type .desk-top'],
    ['/stamps?by=new', '.balloon', '.balloon-holder'],
    ['/users?period=all', '.sky-face', '.sky-column > strong'],
  ] as const) {
    await open(page, path);
    const [items, far] = [page.locator(item), page.locator(away).last()];
    const look = () => far.screenshot({ animations: 'disabled' });
    await far.scrollIntoViewIfNeeded();
    const before = await look();
    // 同じスタンプや同じ人が、ほかにもあるときとないときの両方を含む。
    for (let index = 0; index < Math.min(3, await items.count()); index++) {
      await items.nth(index).hover();
      await expect(page.locator('main .tip')).toBeVisible();
      expect((await look()).equals(before)).toBe(true);
    }
  }
});

test('グループは円卓で表し、同じ会場のものを隣り合わせ、顔を指すと同じ人の席を線でつなぐ', async ({ page }) => {
  await open(page, '/groups');
  const desks = page.locator('.desk');
  await expect(desks).toHaveCount(47);
  const found = await desks.evaluateAll((items) =>
    items.map((item) => {
      const { left, top, width } = item.getBoundingClientRect();
      const [x, y] = [left + width / 2, top + width / 2];
      const table = item.querySelector('.desk-top')?.getBoundingClientRect() ?? new DOMRect();
      const corners = (box: DOMRect) =>
        [box.left, box.right].flatMap((across) =>
          [box.top, box.bottom].map((down) => Math.hypot(across - x, down - y)),
        );
      return {
        name: (item as HTMLElement).dataset.key ?? '',
        hall: 'hall' in (item as HTMLElement).dataset,
        x,
        y,
        radius: width / 2,
        // 名前は、卓の外へはみ出さない。
        text:
          Math.max(
            ...[...item.querySelectorAll('strong')].flatMap((line) => {
              const range = document.createRange();
              range.selectNodeContents(line);
              return corners(range.getBoundingClientRect());
            }),
          ) -
          table.width / 2,
        // 席は、卓と重ならず、円卓の枠からもはみ出さない。
        seats: [...item.querySelectorAll('.seat')].map((seat) => {
          const box = seat.getBoundingClientRect();
          return Math.hypot(box.left + box.width / 2 - x, box.top + box.width / 2 - y);
        }),
        table: table.width / 2,
        label: [...item.querySelectorAll('strong')].map(({ textContent }) => textContent).join(''),
      };
    }),
  );
  for (const { name, radius, text, seats, table, label } of found) {
    expect(label).toBe(`@${name}`);
    expect([name, text < 3]).toEqual([name, true]);
    for (const seat of seats) {
      expect(seat - 14).toBeGreaterThan(table);
      expect(seat + 14).toBeLessThan(radius + 1);
    }
  }
  const apart = (a: (typeof found)[number], b: (typeof found)[number]) =>
    Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius;
  expect(found.flatMap((a, index) => found.slice(index + 1).filter((b) => apart(a, b) < 3))).toEqual([]);
  // 班の円卓は、参加者のグループの隣に集まる。
  const [host, ...teams] = ['camp_participants', 'camp_team_red', 'camp_team_blue'].map((name) =>
    found.find((desk) => desk.name === name),
  );
  for (const team of teams) expect(host && team && host.hall && team.hall && apart(host, team) < 20).toBe(true);

  const same = page.locator('.seat[data-of]', { has: page.locator('.avatar') });
  const repeated = await same.evaluateAll((seats) => {
    const ids = seats.map((seat) => seat.getAttribute('data-of') ?? '');
    return (
      ids.find((id) => ids.filter((other) => other === id).length === 4) ??
      ids.find((id, index) => ids.indexOf(id) !== index)
    );
  });
  const linked = page.locator(`.seat[data-of="${repeated}"]`);
  const times = await linked.count();
  await linked.first().hover();
  await expect(page.locator('.seat[data-linked]')).toHaveCount(times);
  await expect(page.locator('.desks .tip')).toContainText(new RegExp(`@[\\w-]+.*${times}つに参加`));
  // 指している席から、ほかの席の縁まで、線が届く。
  const ends = await page.locator('.desk-threads > path').evaluateAll((paths) =>
    (paths as SVGPathElement[]).map((path) => {
      const seats = [...document.querySelectorAll('.seat[data-linked]')].map((seat) => {
        const { left, top, width } = seat.getBoundingClientRect();
        return { x: left + width / 2, y: top + width / 2 };
      });
      return [0, path.getTotalLength()].map((length) => {
        const { x, y } = path.getPointAtLength(length).matrixTransform(path.getScreenCTM() ?? undefined);
        return Math.round(Math.min(...seats.map((seat) => Math.hypot(seat.x - x, seat.y - y))));
      });
    }),
  );
  expect(ends).toEqual(Array.from({ length: times - 1 }, () => [17, 17]));
  await page.mouse.move(0, 0);
  await expect(page.locator('.desk-threads')).toHaveCount(0);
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
  await expect(page.locator('.area-map .tip')).toContainText('#');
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
  const total = page.locator('.figure-header > strong .sr-only');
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
  await expect(page.locator('.figure-header [aria-current]')).toHaveText(path);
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
  await expect(page.locator('.figure-header [aria-current]')).toHaveText(path);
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
  await page.locator('.card', { hasText: 'Rust' }).click();
  await expect(page.locator('.members')).toContainText('@alice');
  await expect(page.locator('.card[aria-current]')).toHaveText(/Rust/);
  await page.getByRole('button', { name: '閉じる' }).click();
  await expect(page.locator('.members')).toHaveCount(0);
});

test('番号だけが違うタグは1枚にまとめ、押すと中のタグを並べる', async ({ page }) => {
  await open(page, '/tags');
  const similar = page.locator('.card', { hasText: 'チーム' });
  await expect(similar).toHaveCount(1);
  await expect(similar).toContainText('ほか12種類');
  await similar.click();
  await expect(similar).toHaveCount(13);
  await page.getByRole('link', { name: 'すべてのタグ' }).click();
  await expect(similar).toHaveCount(1);
  await page.getByRole('radio', { name: '自分' }).check();
  await expect(similar).toHaveCount(12);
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
