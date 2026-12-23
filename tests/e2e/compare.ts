import type { Page } from '@playwright/test';
import { lateQueue } from '@/client/lib/payload';

// 集計が間に合わなかった応答には骨組みが入り、結果は続きで届く。そのときは、揃ってから取り直したHTMLと比べる。
const complete = async (page: Page, html: string) => {
  let source = html;
  for (let count = 0; source.includes(`self.${lateQueue}`); count++) {
    if (count === 5) throw new Error('結果の揃ったHTMLを取得できませんでした');
    await page.waitForLoadState('networkidle');
    source = await (await page.request.get(page.url())).text();
  }
  return source;
};

// 引き継ぎで描き直しが起きると、表示がちらつき、スクリプトの処理も増える。
// ブラウザが測って初めて決まるもの (畳んだ投稿のボタン、音声の長さ) は除いて比べる。
export const compareWithHtml = async (page: Page, html: string) =>
  page.evaluate(
    (source) => {
      const read = (from: Document) => {
        const root = from.getElementById('root')?.cloneNode(true) as HTMLElement;
        for (const element of root.querySelectorAll('.fold-button, .audio')) element.remove();
        // 続きがあるかどうかは、画面の幅が決まってから測る。
        for (const element of root.querySelectorAll('[data-clipped]')) element.removeAttribute('data-clipped');
        // styleの書き方や属性の順序の違いは、表示に影響しないので揃える。
        for (const element of root.querySelectorAll<HTMLElement>('[style]')) {
          if (element.style.length > 0) element.setAttribute('style', element.style.cssText);
          else element.removeAttribute('style');
        }
        // 入力欄の状態は、属性ではなく今の値で比べる。
        for (const element of root.querySelectorAll('input')) {
          element.setAttribute('value', element.value);
          element.toggleAttribute('checked', element.checked);
        }
        // 選択肢の状態は複製されないため、元の要素から読む。
        const options = from.querySelectorAll<HTMLOptionElement>('#root option');
        for (const [index, element] of root.querySelectorAll('option').entries()) {
          element.toggleAttribute('selected', options[index]?.selected);
        }
        for (const element of root.querySelectorAll('*')) {
          const attributes = [...element.attributes].sort((x, y) => (x.name < y.name ? -1 : 1));
          for (const { name } of attributes) element.removeAttribute(name);
          for (const { name, value } of attributes) element.setAttribute(name, value);
        }
        return root.innerHTML.replaceAll('><', '>\n<').split('\n');
      };
      const [before, after] = [read(new DOMParser().parseFromString(source, 'text/html')), read(document)];
      const length = Math.max(before.length, after.length);
      const at = Array.from({ length }, (_, index) => index).find((index) => before[index] !== after[index]);
      return at === undefined ? null : { before: before.slice(at, at + 5), after: after.slice(at, at + 5) };
    },
    await complete(page, html),
  );
