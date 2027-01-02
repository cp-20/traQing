import { expect, test } from 'bun:test';
import type { Channel, User, UserGroup } from '@/server/traq/client';
import { buildDirectory } from '@/server/traq/directory';
import { isBlank, renderMarkdown } from '@/server/traq/messages';

const attack = '"><img src=x onerror=alert(1)><script>alert(1)</script>';
const uuid = (n: number) => `01900000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const names = buildDirectory(
  [
    { id: uuid(1), name: 'alice', displayName: attack, bot: false, iconFileId: uuid(9) },
    { id: uuid(2), name: `evil${attack}`, displayName: 'x', bot: false, iconFileId: uuid(9) },
  ] as User[],
  [{ id: uuid(3), name: 'general', parentId: null, topic: '', archived: false, children: [] }] as unknown as Channel[],
  [{ id: uuid(4), name: 'iine', fileId: uuid(5), creatorId: uuid(1), createdAt: '2024-01-01T00:00:00Z' }],
  [{ id: uuid(6), name: attack }] as unknown as UserGroup[],
);

type Element = { tag: string; attributes: Record<string, string> };

const elementsOf = (html: string) => {
  const elements: Element[] = [];
  new HTMLRewriter()
    .on('*', {
      element: ({ tagName, attributes }) => {
        elements.push({ tag: tagName, attributes: Object.fromEntries(attributes) });
      },
    })
    .transform(html);
  return elements;
};

const mention = (type: string, raw: string, id: string) => `!${JSON.stringify({ type, raw, id })}`;

const attacks = {
  本文: attack,
  リンクの文字: `[${attack}](https://example.com/)`,
  リンク先:
    '[押して](javascript:alert(1)) [押して](JaVaScRiPt:alert(1)) [押して](data:text/html,<script>alert(1)</script>)',
  URLの続き: 'https://example.com/"onmouseover="alert(1)',
  画像: `![${attack}](https://example.com/x.png"onerror="alert(1))`,
  コード: `\`${attack}\`\n\n\`\`\`html\n${attack}\n\`\`\`\n\n\`\`\`"><script>alert(1)</script>\nx\n\`\`\``,
  表: `| ${attack} |\n| --- |\n| ${attack} |`,
  数式: `$\\href{javascript:alert(1)}{x}$ $\\htmlData{x=1}{x}$ $\\text{${attack}}$`,
  スタンプの名前: `:${attack}: :iine${attack}: :iine.ex-large${attack}:`,
  メンション: [
    mention('user', `@alice${attack}`, uuid(1)),
    mention('group', `@${attack}`, uuid(6)),
    mention('channel', `#general${attack}`, uuid(3)),
    mention('user', '@x', `${uuid(1)}"onclick="alert(1)`),
  ].join(' '),
  伏せ字: `!!${attack}!!`,
};

// 描画したHTMLはそのまま画面に埋め込む。traQのパーサーを更新したときも、ここで安全を確かめる。
for (const [place, content] of Object.entries(attacks)) {
  test(`${place}に書かれたHTMLを、要素や属性として解釈しない`, () => {
    const { renderedText } = renderMarkdown(content, names);
    const elements = elementsOf(renderedText);
    expect(elements.filter(({ tag }) => /^(script|iframe|object|embed|form|base|meta|link)$/.test(tag))).toEqual([]);
    const attributes = elements.flatMap((element) => Object.entries(element.attributes));
    expect(attributes.filter(([name]) => name.startsWith('on'))).toEqual([]);
    const links = attributes.filter(([name]) => /^(href|src|action|formaction|xlink:href)$/.test(name));
    expect(links.filter(([, value]) => !/^(https?:|mailto:|\/|#)/.test(value))).toEqual([]);
  });
}

test('メンションとチャンネル名は、リンクにせず文字のまま見分けられるようにする', () => {
  const read = (content: string) =>
    elementsOf(renderMarkdown(content, names).renderedText).filter(({ attributes }) => attributes.class);
  const [user] = read(mention('user', '@alice', uuid(1)));
  expect(user).toEqual({ tag: 'span', attributes: { class: 'message-user-link', 'data-mention': uuid(1) } });
  const [channel] = read(mention('channel', '#general', uuid(3)));
  expect(channel).toEqual({ tag: 'span', attributes: { class: 'message-channel-link' } });
  const { renderedText } = renderMarkdown(`${mention('user', '@alice', uuid(1))} です`, names);
  expect(renderedText).toContain('>@alice</span> です');
});

test('名前の一覧にあるスタンプだけを画像にする', () => {
  const html = (content: string) => renderMarkdown(content, names).renderedText;
  expect(html(':iine:')).toContain(`/stamp/${uuid(4)}?`);
  expect(html(':Iine: :unknown:')).not.toContain('/stamp/');
  expect(html(':@alice:')).toContain('/icon/alice?');
});

test('スタンプの画像は、表示する大きさに合わせて選ぶ', () => {
  const widthOf = (content: string) =>
    elementsOf(renderMarkdown(content, names).renderedText)
      .flatMap(({ attributes }) => attributes.style?.match(/width=(\d+)&amp;height=\1\)/)?.[1] ?? [])
      .join();
  expect(widthOf(':iine.small:')).toBe('48');
  expect(widthOf(':iine: :@alice:')).toBe('64,64');
  expect(widthOf(':iine.large:')).toBe('96');
  expect(widthOf(':iine.ex-large.rotate: :iine:')).toBe('128,64');
});

test('画像や引用だけの投稿は空とみなし、スタンプや数式だけの投稿は空とみなさない', () => {
  const blank = (content: string) => isBlank(renderMarkdown(content, names).renderedText);
  expect(blank(`https://q.trap.jp/files/${uuid(8)}`)).toBe(true);
  expect(blank('')).toBe(true);
  for (const content of ['あ', ':iine:', ':@alice:', '$x$', '---', '![a](https://q.trap.jp/a.png)']) {
    expect([content, blank(content)]).toEqual([content, false]);
  }
});

test('引用とファイルのURLは、本文から除いて別に返す', () => {
  const quote = `https://q.trap.jp/messages/${uuid(7)}`;
  const file = `https://q.trap.jp/files/${uuid(8)}`;
  const { embeddings, renderedText } = renderMarkdown(`こんにちは\n${quote}\n${file}`, names);
  expect(embeddings.map((item) => ('id' in item ? [item.type, item.id] : [item.type]))).toEqual([
    ['message', uuid(7)],
    ['file', uuid(8)],
  ]);
  expect(renderedText).toContain('こんにちは');
  expect(renderedText).not.toContain(uuid(7));
});
