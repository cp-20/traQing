export type Point = { x: number; y: number };
// centerは表示領域の中心から見た画像の中心の位置。
export type ImageView = { center: Point; zoom: number; rotate: number };
type Size = { width: number; height: number };

export const initialView: ImageView = { center: { x: 0, y: 0 }, zoom: 1, rotate: 0 };

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
const clampCenter = ({ x, y }: Point, zoom: number, { width, height }: Size) => ({
  x: clamp(x, (width * zoom) / 2),
  y: clamp(y, (height * zoom) / 2),
});

export const panBy = (view: ImageView, x: number, y: number, size: Size): ImageView => ({
  ...view,
  center: clampCenter({ x: view.center.x + x, y: view.center.y + y }, view.zoom, size),
});

// fromにあった画像上の点がtoに来るように拡大する。ホイールではfromとtoが同じになる。
export const zoomBy = (view: ImageView, ratio: number, from: Point, to: Point, size: Size): ImageView => {
  const zoom = Math.max(1, view.zoom * ratio);
  const scale = zoom / view.zoom;
  const center = { x: to.x + (view.center.x - from.x) * scale, y: to.y + (view.center.y - from.y) * scale };
  return { ...view, zoom, center: clampCenter(center, zoom, size) };
};

const wheelUnits = [1, 10, 20];

// Ctrl (トラックパッドのピンチを含む) で拡大、AltかMetaで回転、それ以外で移動する。係数は本家と同じ。
export const applyWheel = (
  view: ImageView,
  event: Pick<WheelEvent, 'deltaX' | 'deltaY' | 'deltaMode' | 'ctrlKey' | 'altKey' | 'metaKey'>,
  cursor: Point,
  size: Size,
) => {
  const unit = wheelUnits[event.deltaMode] ?? 1;
  const deltaX = event.deltaX * unit;
  const deltaY = event.deltaY * unit;
  if (event.altKey || event.metaKey) return { ...view, rotate: (view.rotate + (deltaY > 0 ? 5 : -5)) % 360 };
  if (event.ctrlKey) return zoomBy(view, Math.exp(-deltaY * 0.01), cursor, cursor, size);
  return panBy(view, -deltaX * 0.5, -deltaY * 0.5, size);
};
