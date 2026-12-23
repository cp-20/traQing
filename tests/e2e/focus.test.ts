import { expect, open, test } from './fixtures';

// 枠を付ける指定があっても、はみ出しを隠す親や、上に重なる画像があると見えない。
// 指定ではなく画素を比べ、選んだものから上下左右のどちらへ進んでも枠に当たることを確かめる。
const targets = 'a[href], button:not(:disabled), input:not(:disabled), textarea, video, [tabindex="0"]';

const paths = [
  '/',
  '/users',
  '/users/alice',
  '/users/Bob/recap/2026',
  '/channels',
  '/channels/gps/times/alice',
  '/stamps',
  '/stamps/iine',
  '/messages',
  '/groups',
  '/tags',
  '/subscriptions',
  '/playground',
];

// どの画面にもある外枠は、一度だけ別に調べる。
const areas = [
  ...paths.map((path) => ({ path, name: path, outside: false })),
  { path: '/', name: '外枠', outside: true },
];

for (const width of [1280, 360]) {
  for (const { path, name: area, outside } of areas) {
    test(`${area} でキーボードで選んだものの枠が、欠けずに見える (幅${width}px)`, async ({ page }) => {
      // 部品の数だけ画面を撮るので、混んだ機械では既定の30秒に収まらない。
      test.slow();
      await page.setViewportSize({ width, height: 900 });
      await open(page, path);
      await page.waitForLoadState('networkidle');
      // 同じ部品は1つだけ調べる。
      const names = await page.evaluate(
        ([selector, outer]) => {
          const kinds = new Map<string, Element>();
          for (const element of document.querySelectorAll<HTMLElement>(selector)) {
            const { width: across, height } = element.getBoundingClientRect();
            const shown = element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
            if (!shown || across < 2 || height < 2 || height > innerHeight - 200) continue;
            if (element.closest('.sr-only') || element.matches('[href="#main"]')) continue;
            if (outer === Boolean(element.closest('main'))) continue;
            const name = [element, element.parentElement]
              .map((item) => `${item?.tagName.toLowerCase()}.${item?.className ?? ''}`)
              .join(' < ');
            if (!kinds.has(name)) kinds.set(name, element);
          }
          Object.assign(window, { kinds });
          const style = document.createElement('style');
          style.id = 'hide-ring';
          style.media = 'not all';
          style.textContent = '*, ::before, ::after { outline-color: transparent !important }';
          document.head.append(style);
          return [...kinds.keys()];
        },
        [targets, outside] as const,
      );
      expect(names.length).toBeGreaterThan(0);

      // キーボードで操作しているときだけ、枠が付く。
      await page.keyboard.press('Tab');
      const missing: string[] = [];
      for (const name of names) {
        const center = await page.evaluate((key) => {
          const element = (window as unknown as { kinds: Map<string, HTMLElement> }).kinds.get(key);
          if (!element?.isConnected) return;
          // カード全体が押せるときは、枠もカードに付く。
          (element.closest('.post-header') ? element.closest('.post') : element)?.scrollIntoView({
            block: 'center',
            inline: 'center',
          });
          element.focus({ preventScroll: true });
          const { left, top, width: across, height } = element.getBoundingClientRect();
          return { x: left + across / 2, y: top + height / 2, across, height };
        }, name);
        if (!center) continue;
        const shot = async (media: string) => {
          await page.locator('#hide-ring').evaluate((style: HTMLStyleElement, value) => {
            style.media = value;
          }, media);
          return (await page.screenshot({ scale: 'css' })).toString('base64');
        };
        const [shown, hidden] = [await shot('not all'), await shot('all')];
        const sides = await page.evaluate(
          async ([before, after, { x, y, across, height }]) => {
            const pixels = async (source: string) => {
              const bitmap = await createImageBitmap(
                new Blob([Uint8Array.from(atob(source), (character) => character.charCodeAt(0))]),
              );
              const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
              context?.drawImage(bitmap, 0, 0);
              return context?.getImageData(0, 0, bitmap.width, bitmap.height);
            };
            const [a, b] = [await pixels(before), await pixels(after)];
            if (!a || !b) return [];
            const differs = (px: number, py: number) => {
              const at = (py * a.width + px) * 4;
              return [0, 1, 2].some((offset) => Math.abs((a.data[at + offset] ?? 0) - (b.data[at + offset] ?? 0)) > 24);
            };
            const directions = { 左: [-1, 0], 右: [1, 0], 上: [0, -1], 下: [0, 1] } as const;
            // 値の表示などが枠の一部に重なることはあるので、3か所のどれかで当たればよい。
            const reaches = (dx: number, dy: number, shift: number) => {
              let px = Math.round(x + dy * across * shift);
              let py = Math.round(y + dx * height * shift);
              for (; px >= 0 && py >= 0 && px < a.width && py < a.height; px += dx, py += dy) {
                if (differs(px, py)) return true;
              }
              return false;
            };
            return Object.entries(directions).flatMap(([side, [dx, dy]]) =>
              [-0.3, 0, 0.3].some((shift) => reaches(dx, dy, shift)) ? [] : side,
            );
          },
          [shown, hidden, center] as const,
        );
        if (sides.length > 0) {
          missing.push(`${name}: ${sides.join('')}`);
          await test.info().attach(name, { body: Buffer.from(shown, 'base64'), contentType: 'image/png' });
        }
      }
      expect(missing).toEqual([]);
    });
  }
}
