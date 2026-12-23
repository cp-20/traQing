import { expect, test } from 'bun:test';
import { columnsOf, heightOf } from '@/client/message/columns';
import type { MessageView } from '@/shared/types';

const post = (html: string, rest: object = {}) =>
  ({ html, files: [], quotes: [], embeds: [], ...rest }) as unknown as MessageView;
const image = (width: number, height: number) => ({ type: 'image', thumbnail: { width, height } });
const body = (html: string, rest?: object) => Math.round(heightOf(post(html, rest)) - heightOf(post('')));

test('折り返しや改行で行が増えるほど高く見積もり、上限で止める', () => {
  expect(body('<p>こんにちは</p>\n')).toBe(24);
  expect(body(`<p>${'あ'.repeat(28 * 3)}</p>`)).toBe(72);
  expect(body('<p>1<br />\n2<br />\n3</p>\n')).toBe(72);
  expect(body(`<p>${'あ'.repeat(28 * 100)}</p>`)).toBe(384);
});

test('スタンプは2文字分として数える', () => {
  const stamp = '<i class="emoji message-emoji" title=":iine:" style="background-image: url(/a);">:iine:</i>';
  expect(body(`<p>${stamp.repeat(14)}</p>`)).toBe(24);
  expect(body(`<p>${stamp.repeat(15)}</p>`)).toBe(48);
});

test('画像は、並べた高さを縦横比から見積もる', () => {
  expect(body('', { files: [image(360, 480)] })).toBe(360);
  expect(body('', { files: [image(360, 90)] })).toBe(115);
  expect(body('', { files: [image(360, 360), image(360, 360)] })).toBe(230);
  // 元の画像が小さいときは、引き伸ばさない。
  expect(body('', { files: [image(120, 80)] })).toBe(80);
  // 小さい画像が混ざっても、ほかの画像を縮めない。
  expect(body('', { files: [image(270, 480), image(24, 24)] })).toBe(360);
  // 寸法が分からなければ、4:3とみなす。
  expect(body('', { files: [image(0, 0)] })).toBe(345);
});

test('取得できなかったリンクは、場所を取らない', () => {
  const embed = { type: 'link', url: 'https://example.com', og: null, pending: false };
  expect(body('<p>a</p>', { embeds: [embed] })).toBe(24);
  expect(body('<p>a</p>', { embeds: [{ ...embed, pending: true }] })).toBeGreaterThan(100);
});

test('引用は、引用の引用まで含めて見積もる', () => {
  const quote = (message: MessageView) => ({ quotes: [{ id: '1', state: 'loaded', message }] });
  const once = body('', quote(post('<p>a</p>')));
  expect(once).toBe(72);
  expect(body('', quote(post('<p>a</p>', quote(post('<p>a</p>')))))).toBeGreaterThan(once + 72);
});

test('順位の順に、低いほうの列の下へ置く', () => {
  const [tall, low] = [post('', { files: [image(360, 480)] }), post('<p>a</p>')];
  expect(columnsOf([tall, low, low, low])).toEqual(['left', 'right', 'right', 'right']);
  expect(columnsOf([low, low, low])).toEqual(['left', 'right', 'left']);
  // 後ろに増えても、前の並びは変わらない。
  const many = [low, tall, low, tall, low, low];
  expect(columnsOf(many).slice(0, 3)).toEqual(columnsOf(many.slice(0, 3)));
});
