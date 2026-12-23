import type { TargetedPointerEvent } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { formatDateTime } from '@/shared/time';
import type { FileView } from '@/shared/types';
import { useHref } from '../lib/app-context';
import { channelPath, userPath } from '../lib/paths';
import { Icon } from '../ui/icon';
import { FileDescription, rawUrl } from './files';
import { applyWheel, initialView, type Point, panBy, zoomBy } from './image-view';

const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

type AreaEvent = TargetedPointerEvent<HTMLDivElement>;

// 操作と配置は、本家のFileModalとImageViewerに合わせる。
export const ImageViewer = ({ file, onClose }: { file: FileView; onClose: () => void }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  // 画像の外を押したまま動かさずに離したら閉じる。
  const outside = useRef<Point | undefined>(undefined);
  const href = useHref();
  const [view, setView] = useState(initialView);

  const size = () => ({ width: image.current?.offsetWidth ?? 0, height: image.current?.offsetHeight ?? 0 });
  const toCenter = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const rect = area.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.x - rect.width / 2, y: clientY - rect.y - rect.height / 2 };
  };

  useLayoutEffect(() => {
    dialog.current?.showModal();
    const node = area.current;
    // ページ自体の拡大やスクロールを止めるため、passiveでないリスナーを使う。
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const cursor = toCenter(event);
      setView((current) => applyWheel(current, event, cursor, size()));
    };
    node?.addEventListener('wheel', onWheel, { passive: false });
    return () => node?.removeEventListener('wheel', onWheel);
  }, []);

  const onPointerDown = (event: AreaEvent) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = toCenter(event);
    pointers.current.set(event.pointerId, point);
    outside.current = event.target !== image.current && pointers.current.size === 1 ? point : undefined;
  };
  const onPointerMove = (event: AreaEvent) => {
    const active = pointers.current;
    const previous = active.get(event.pointerId);
    if (!previous) return;
    const next = toCenter(event);
    const other = [...active].find(([id]) => id !== event.pointerId)?.[1];
    active.set(event.pointerId, next);
    if (outside.current && distance(outside.current, next) > 4) outside.current = undefined;
    if (active.size > 2) return;
    if (!other) {
      setView((current) => panBy(current, next.x - previous.x, next.y - previous.y, size()));
      return;
    }
    const before = distance(previous, other);
    if (before === 0) return;
    setView((current) =>
      zoomBy(current, distance(next, other) / before, midpoint(previous, other), midpoint(next, other), size()),
    );
  };
  const onPointerEnd = (event: AreaEvent) => pointers.current.delete(event.pointerId);
  const onPointerUp = (event: AreaEvent) => {
    onPointerEnd(event);
    if (outside.current) dialog.current?.close();
    outside.current = undefined;
  };

  return (
    <dialog ref={dialog} class="viewer" aria-label={file.name} onClose={onClose}>
      <div class="viewer-bar viewer-header">
        <FileDescription file={file} />
        <button type="button" aria-label="閉じる" onClick={() => dialog.current?.close()}>
          <Icon name="close" size={24} />
        </button>
      </div>
      <div
        ref={area}
        class="viewer-area"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerEnd}
      >
        <div style={{ transform: `translate(${view.center.x}px, ${view.center.y}px) scale(${view.zoom})` }}>
          <img
            ref={image}
            src={rawUrl(file.id)}
            alt={file.name}
            draggable={false}
            style={{ transform: `rotate(${view.rotate}deg)` }}
          />
        </div>
      </div>
      <div class="viewer-bar viewer-footer">
        <div>
          {file.channel && <a href={href(channelPath(file.channel.path))}>#{file.channel.path}</a>}
          {file.uploader && (
            <a href={href(userPath(file.uploader.name))}>
              <Icon name="user" size={20} />
              <bdi>{file.uploader.displayName}</bdi>
            </a>
          )}
        </div>
        <time dateTime={new Date(file.createdAt).toISOString()}>{formatDateTime(file.createdAt)}</time>
      </div>
    </dialog>
  );
};
