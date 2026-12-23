import { expect, test } from 'bun:test';
import render from 'preact-render-to-string';
import { withUnits } from '@/client/lib/style-units';

test('サーバーでの描画と同じプロパティにだけ、pxを補う', () => {
  const names = [
    ...['width', 'height', 'maxHeight', 'minWidth', 'top', 'left', 'bottom', 'gap', 'padding', 'marginTop', 'fontSize'],
    ...['borderRadius', 'gridRow', 'gridColumn', 'opacity', 'zIndex', 'order', 'flexGrow', 'flex', 'fontWeight'],
    // aspectRatioはサーバー側がpxを付けてしまうため、文字列で書く。
    ...['lineHeight', '--share'],
  ];
  for (const name of names) {
    const [, server] = render(<i style={{ [name]: 2 }} />).match(/style="[^:]+:([^;"]+)/) ?? [];
    expect([name, String(withUnits({ [name]: 2 })[name])]).toEqual([name, server ?? '']);
  }
  expect(withUnits({ width: '50%', height: undefined })).toEqual({ width: '50%', height: undefined });
});
