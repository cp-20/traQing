import { expect, test } from 'bun:test';
import { imageUrl, imageWidth } from '@/shared/images';

test('画像は、表示する大きさ以上でいちばん小さいものを選ぶ', () => {
  expect([16, 32, 33, 48, 56, 80, 112, 128].map(imageWidth)).toEqual([32, 32, 48, 48, 64, 96, 128, 128]);
});

test('元の画像より大きい画像は頼まない', () => {
  expect([129, 256, 1000].map(imageWidth)).toEqual([256, 256, 256]);
});

test('名前に記号があっても、別の画像を指さない', () => {
  expect(imageUrl('https://a.example', 'icon', 'Webhook#a/?b', 32)).toBe(
    'https://a.example/icon/Webhook%23a%2F%3Fb?format=webp&width=32&height=32',
  );
});
