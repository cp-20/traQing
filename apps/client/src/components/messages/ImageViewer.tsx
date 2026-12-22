import { IconUser, IconX } from '@tabler/icons-react';
import { type FC, type PointerEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useChannels } from '@/hooks/useChannels';
import type { FileMeta } from '@/hooks/useServerData';
import { useUsers } from '@/hooks/useUsers';
import { FileDescription } from './FileDescription';
import { formatDate, rawUrl } from './file';
import { applyWheel, initialView, type Point, panBy, zoomBy } from './imageView';
import './ImageViewer.css';

const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// 操作と配置は本家のFileModalとImageViewerに合わせる。
const ImageViewer: FC<{ meta: FileMeta; onClose: () => void }> = ({ meta, onClose }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  // 画像の外を押したまま動かさずに離したら閉じる。
  const outside = useRef<Point>(undefined);
  const [view, setView] = useState(initialView);
  const { getChannelName } = useChannels();
  const { getUserFromId } = useUsers();
  const channel = meta.channelId && getChannelName(meta.channelId);
  const user = meta.uploaderId ? getUserFromId(meta.uploaderId) : undefined;

  const size = () => ({ width: image.current?.offsetWidth ?? 0, height: image.current?.offsetHeight ?? 0 });
  const toCenter = ({ clientX, clientY }: { clientX: number; clientY: number }) => {
    const rect = area.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - rect.x - rect.width / 2, y: clientY - rect.y - rect.height / 2 };
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: sizeとtoCenterはrefだけを参照する
  useEffect(() => {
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

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = toCenter(event);
    pointers.current.set(event.pointerId, point);
    outside.current = event.target !== image.current && pointers.current.size === 1 ? point : undefined;
  };
  const onPointerMove = (event: PointerEvent) => {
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
  const onPointerUp = (event: PointerEvent) => {
    onPointerEnd(event);
    if (outside.current) dialog.current?.close();
    outside.current = undefined;
  };
  const onPointerEnd = (event: PointerEvent) => pointers.current.delete(event.pointerId);

  return (
    <dialog ref={dialog} className="traq-viewer" aria-label={meta.name} onClose={onClose}>
      <div className="traq-viewer-body">
        <div className="traq-viewer-bar traq-viewer-header">
          <FileDescription meta={meta} />
          <button type="button" aria-label="閉じる" onClick={() => dialog.current?.close()}>
            <IconX size={24} />
          </button>
        </div>
        <div
          ref={area}
          className="traq-viewer-area"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerEnd}
        >
          <div style={{ transform: `translate(${view.center.x}px, ${view.center.y}px) scale(${view.zoom})` }}>
            <img
              ref={image}
              src={rawUrl(meta.id)}
              alt={meta.name}
              draggable={false}
              style={{ transform: `rotate(${view.rotate}deg)` }}
            />
          </div>
        </div>
        <div className="traq-viewer-bar traq-viewer-footer">
          <div>
            {channel && <Link to={`/channels/${channel}`}>#{channel}</Link>}
            {user && (
              <Link to={`/users/${encodeURIComponent(user.name)}`} className="traq-viewer-user">
                <IconUser size={20} />
                <bdi>{user.displayName}</bdi>
              </Link>
            )}
          </div>
          <time dateTime={meta.createdAt}>{formatDate(new Date(meta.createdAt))}</time>
        </div>
      </div>
    </dialog>
  );
};

export default ImageViewer;
