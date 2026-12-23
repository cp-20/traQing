import { expect, open, test } from './fixtures';

const paths = [
  '/',
  '/users',
  '/users/alice',
  '/users/Bob/recap/2026',
  '/channels',
  '/messages',
  '/groups',
  '/subscriptions',
];

for (const width of [1440, 1280, 390]) {
  test.describe(`幅${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    test('アイコンは、隣の文字の見えている部分の中央に揃える', async ({ page }) => {
      const seen = new Set<string>();
      const wrong = new Set<string>();
      for (const path of paths) {
        await open(page, path);
        const found = await page.locator('svg.icon').evaluateAll((icons) =>
          icons.flatMap((icon) => {
            const parent = icon.parentElement;
            const box = icon.getBoundingClientRect();
            if (!parent || box.width === 0) return [];
            const name = `${parent.tagName.toLowerCase()}.${parent.className}`;
            // 裸の文字は、フォントが上下に持つ余白を除けない。Textで包む。
            const bare = [...parent.childNodes].some(
              (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
            );
            const text = [...parent.children].find((item) => item.matches('.text, .text-clip'));
            const { flexDirection } = getComputedStyle(parent);
            const shown = text?.getBoundingClientRect();
            if (
              !shown?.width ||
              flexDirection.startsWith('column') ||
              getComputedStyle(parent).display.includes('grid')
            ) {
              return [{ name, off: bare ? 'Textで包んでいない' : 0 }];
            }
            const off = box.top + box.height / 2 - (shown.top + shown.height / 2);
            return [{ name, off: bare ? 'Textで包んでいない' : Math.abs(off) > 0.75 ? off : 0 }];
          }),
        );
        for (const { name, off } of found) {
          seen.add(name);
          if (off) wrong.add(`${path} ${name}: ${off}`);
        }
      }
      expect(seen.size).toBeGreaterThan(12);
      expect([...wrong]).toEqual([]);
    });

    test('パネルの中身は、内側の余白からはみ出さず、見出しの上はどれも同じだけ空ける', async ({ page }) => {
      const wrong: string[] = [];
      for (const path of paths) {
        await open(page, path);
        wrong.push(
          ...(await page.locator('.panel').evaluateAll((panels, at) => {
            const problems: string[] = [];
            for (const panel of panels) {
              const box = panel.getBoundingClientRect();
              const { paddingLeft, borderLeftWidth } = getComputedStyle(panel);
              const inset = Number.parseFloat(paddingLeft) + Number.parseFloat(borderLeftWidth);
              const name = `${at} ${panel.className} ${panel.querySelector('h2')?.textContent ?? ''}`;
              // 押せる範囲を広げるために外へ出している部品は、中の文字で見る。
              const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
              for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                const parent = node.parentElement;
                if (!node.textContent?.trim() || !parent?.checkVisibility({ opacityProperty: true })) continue;
                if (parent.closest('.sr-only, .map-view, .sky, .trend, .tooltip, .tip, .digit')) continue;
                const range = document.createRange();
                range.selectNodeContents(node);
                const { left, right } = range.getBoundingClientRect();
                const clipped = parent.closest('.text-clip, .lone-name, .shortened-path, pre, .table-wrap, .segmented');
                if (left < box.left + inset - 1.5 || (!clipped && right > box.right - inset + 1.5)) {
                  problems.push(
                    `${name}: 「${node.textContent}」が${(left - box.left).toFixed(1)}pxから${(box.right - right).toFixed(1)}pxにある`,
                  );
                }
              }
              // 文字から始まるパネルは、上を横より少し広く、どの画面でも同じだけ取る。
              const icon = panel.querySelector(
                '.panel-header:not(:has(.segmented, .pager, .button)) .heading svg, .metric-label svg, .recap-totals dt svg',
              );
              if (!icon || panel.closest('[data-controls]') || panel.matches('.mine')) continue;
              const mark = icon.getBoundingClientRect();
              const wider = mark.top - box.top - inset;
              if (wider < 5 || wider > 9) problems.push(`${name}: 見出しの上が、横より${wider.toFixed(1)}px広い`);
            }
            return problems;
          }, path)),
        );
      }
      expect(wrong).toEqual([]);
    });

    test('横に並ぶ同じ部品は、同じ高さの段に乗せる', async ({ page }) => {
      const wrong: string[] = [];
      // 桁数や名前の長さで折り返すと、1つだけ段が増える。
      const groups = ['.metric-choices', '.mine', '.recap-totals'];
      const parts = ['.metric-label, dt', '.digits, strong:not(:has(.digits))', '.change'];
      for (const path of ['/', '/users/alice', '/users/Bob/recap/2026']) {
        await open(page, path);
        for (const group of groups) {
          for (const part of parts) {
            const tops = await page
              .locator(group)
              .locator(part)
              .evaluateAll((items) => items.map((item) => Math.round(item.getBoundingClientRect().top)));
            const rows = new Set(tops);
            // スマホの振り返りだけは、2つずつ2段に分ける。
            const allowed = group === '.recap-totals' && width < 768 ? 2 : 1;
            if (rows.size > allowed) wrong.push(`${path} ${group} ${part}: ${tops.join()}`);
          }
        }
      }
      expect(wrong).toEqual([]);
    });

    test('ホームの件数は、どれも見出しから増減までの間が同じ', async ({ page }) => {
      await open(page, '/');
      const gaps = await page.locator('.metrics :is(.metric, .fact)').evaluateAll((items) =>
        items.map((item) => {
          const middle = (selector: string) => {
            const box = item.querySelector(selector)?.getBoundingClientRect();
            return box ? box.top + box.height / 2 : 0;
          };
          const label = middle('.metric-label');
          const change = middle('.change');
          return Math.round((change - label) * 2) / 2;
        }),
      );
      expect(gaps.length).toBeGreaterThan(3);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
    });

    test('増減は、同じ並びの中では、件数の横か下のどちらかに揃える', async ({ page }) => {
      for (const path of ['/', '/users/alice', '/users/Bob/recap/2026']) {
        await open(page, path);
        for (const group of ['.metrics', '.mine', '.recap-totals']) {
          const places = await page
            .locator(group)
            .locator('.change')
            .evaluateAll((items) =>
              items.map((item) => {
                const number = item.parentElement?.querySelector('.digits, strong')?.getBoundingClientRect();
                return number && item.getBoundingClientRect().top >= number.bottom - 8 ? '下' : '横';
              }),
            );
          expect(new Set(places).size, `${path} ${group}: ${places.join()}`).toBeLessThanOrEqual(1);
        }
      }
    });

    test('順位の行は、名前と件数、添えた文字と増減を、それぞれ同じ高さに置く', async ({ page }) => {
      await open(page, '/');
      const rows = await page.locator('.columns .row').evaluateAll((items) =>
        items.map((row) => {
          const center = (selector: string) => {
            const box = row.querySelector(selector)?.getBoundingClientRect();
            return box && box.top + box.height / 2;
          };
          const across = (selector: string) => {
            const box = row.querySelector(selector)?.getBoundingClientRect();
            return box && box.left + box.width / 2 - row.getBoundingClientRect().left;
          };
          return {
            name: center('.shortened-path') ?? (center('small') === undefined ? undefined : center('bdi')),
            count: center('.count'),
            below: center('small') ?? center('.row-people .avatar'),
            change: center('.change'),
            // 王冠は、枠ではなく絵の位置を見る。枠より大きいと、右下へはみ出す。
            rank: across('.rank svg') ?? across('.rank'),
            crown: center('.rank svg'),
            picture: center('.target > :is(img, .avatar, .image-missing)'),
          };
        }),
      );
      expect(rows.length).toBeGreaterThan(20);
      const off = (a?: number, b?: number) => a !== undefined && b !== undefined && Math.abs(a - b) > 0.6;
      expect(rows.filter(({ name, count, below, change }) => off(name, count) || off(below, change))).toEqual([]);
      expect(rows.filter(({ crown, picture }) => crown && picture).length).toBeGreaterThan(2);
      expect(rows.filter(({ crown, picture }) => off(crown, picture))).toEqual([]);
      // 王冠の数字と、4位以下の数字は、同じ縦の線に並ぶ。
      expect(new Set(rows.map(({ rank }) => Math.round(rank ?? 0))).size).toBe(1);
    });
  });
}
