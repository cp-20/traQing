import { expect, test } from 'bun:test';

const css = await Bun.file('src/client/styles/base.css').text();

const token = (name: string) => {
  const [, light, dark] = css.match(new RegExp(`--${name}: light-dark\\((#\\w{6}), (#\\w{6})\\)`)) ?? [];
  if (!light || !dark) throw new Error(`--${name}がありません`);
  return { light, dark };
};

const luminance = (hex: string) =>
  [1, 3, 5]
    .map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, index) => sum + value * ([0.2126, 0.7152, 0.0722][index] ?? 0), 0);

const contrast = (a: string, b: string) => {
  const [high = 0, low = 0] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

test('文字に使う色は、どちらの配色のどの面でも4.5:1以上で読める', () => {
  for (const text of ['text', 'secondary', 'muted', 'accent', 'up', 'down'])
    for (const surface of ['page', 'surface', 'float'])
      for (const scheme of ['light', 'dark'] as const)
        expect([text, surface, scheme, contrast(token(text)[scheme], token(surface)[scheme]) >= 4.5]).toEqual([
          text,
          surface,
          scheme,
          true,
        ]);
});

test('メダルの数字は、どの色の上でも読める', () => {
  for (const medal of ['gold', 'silver', 'bronze'])
    for (const scheme of ['light', 'dark'] as const)
      expect(contrast('#23190a', token(medal)[scheme])).toBeGreaterThan(4.5);
});
