import { test as base, expect, type Page } from '@playwright/test';
import { appPort, traqPort } from '../../playwright.config';

export { expect } from '@playwright/test';

const control = `http://127.0.0.1:${traqPort + 1}`;
// HTMLが少しずつ届く、遅い回線の代わり。
export const dripOrigin = `http://127.0.0.1:${traqPort + 2}`;

type World = { posts: Record<string, string>; users: { id: string; name: string }[] };

// 指示が効いていないまま進むと、遅いときや失敗したときのつもりのテストが、普段の動きを確かめて終わる。
const direct = async (path: string, body: object) => {
  const res = await fetch(`${control}${path}`, { method: 'PUT', body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`${path} が ${res.status} を返しました`);
};

export const traq = {
  origin: `http://127.0.0.1:${traqPort}`,
  world: async (): Promise<World> => (await fetch(`${control}/world`)).json() as Promise<World>,
  subscriptions: async () => (await fetch(`${control}/subscriptions`)).json() as Promise<Record<string, number>>,
  requests: async () => (await fetch(`${control}/requests`)).json() as Promise<string[]>,
  behave: (behavior: { delays?: Record<string, number>; failures?: Record<string, number> } = {}) =>
    direct('/behavior', behavior),
  slowDatabase: (seconds: number) => direct('/slow-database', { seconds }),
};

// 画面が動く間に起きた問題と、通信を記録する。
const watch = (page: Page) => {
  const problems: string[] = [];
  const requests: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('request', (request) => requests.push(request.url().replace(`http://127.0.0.1:${appPort}`, '')));
  return { problems, requests };
};

type Fixtures = {
  signedIn: boolean;
  log: ReturnType<typeof watch>;
};

export const test = base.extend<Fixtures>({
  signedIn: [true, { option: true }],
  context: async ({ context, signedIn }, use) => {
    if (signedIn) {
      await context.addCookies([{ name: 'traq-auth-token', value: 'user-token', url: `http://127.0.0.1:${appPort}` }]);
    }
    await use(context);
  },
  log: [
    async ({ page }, use) => {
      const log = watch(page);
      await use(log);
    },
    { auto: true },
  ],
});

// スクリプトが動き始めるまで待つ。
export const open = async (page: Page, path: string) => {
  const response = await page.goto(path);
  await page.waitForFunction(() => history.scrollRestoration === 'manual');
  return response;
};

// 操作によらないレイアウトのずれを、動いた要素とともに記録する。
export const recordShifts = async (page: Page) => {
  await page.addInitScript(() => {
    Object.assign(window, { shifts: [] });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number;
        hadRecentInput: boolean;
        sources: { node?: Element; previousRect: DOMRect; currentRect: DOMRect }[];
      })[]) {
        const box = ({ x, y, width, height }: DOMRect) => [x, y, width, height].map(Math.round).join(',');
        const nodes = entry.sources.map(
          ({ node, previousRect, currentRect }) =>
            `${box(previousRect)} → ${box(currentRect)} ${node instanceof Element ? node.outerHTML.slice(0, 120) : node}`,
        );
        if (!entry.hadRecentInput)
          (window as unknown as { shifts: string[] }).shifts.push(`${entry.value.toFixed(5)} ${nodes.join(' / ')}`);
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  // 表示がずれた量の合計を確かめ、超えたら動いた要素を示す。
  return async (limit: number) => {
    const shifts = await page.evaluate(() => (window as unknown as { shifts: string[] }).shifts);
    const total = shifts.reduce((sum, shift) => sum + Number(shift.split(' ')[0]), 0);
    expect(total, shifts.join('\n')).toBeLessThan(limit);
  };
};

export const apiCalls = (requests: string[]) => requests.filter((url) => url.startsWith('/api/q/'));
