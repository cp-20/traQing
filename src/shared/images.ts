// traQが持つのは、アイコンが256px、スタンプが128pxまで。SVGのスタンプだけは、256pxでもくっきり描ける。
// 近い大きさを同じ画像にまとめ、画面をまたいで使い回す。
const widths = [32, 48, 64, 96, 128];
export const imageWidth = (pixels: number) => widths.find((width) => width >= pixels) ?? 256;

export const imageUrl = (origin: string, kind: 'icon' | 'stamp', name: string, width: number) =>
  `${origin}/${kind}/${encodeURIComponent(name)}?format=webp&width=${width}&height=${width}`;
