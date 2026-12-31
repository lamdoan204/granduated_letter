'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent } from 'react';
import type { Wish } from '../types';

const CELL_WIDTH = 256;
const CELL_HEIGHT = 180;
const MAX_SCALE = 2;
type Point = { x: number; y: number };

function touchPair(touches: Touch[]) {
  const [first, second] = [touches[0], touches[1]];
  return {
    center: { x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2 },
    distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY),
  };
}

function seedFor(id: number) {
  const hash = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function noteStyle(id: number): CSSProperties {
  const seed = seedFor(id);
  return {
    '--wish-x': (seed % 21 - 10) + 'px',
    '--wish-y': ((seed >>> 8) % 17 - 8) + 'px',
    '--tilt': ((seed >>> 16) % 9 - 4) + 'deg',
  } as CSSProperties;
}

export default function WishBoard({ wishes, newId, fitRequest }: {
  wishes: Wish[];
  newId: number | null;
  fitRequest: number;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const boardId = useId();
  const hintId = useId();
  const dialogTitle = useId();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState<number | null>(null);
  const [selected, setSelected] = useState<Wish | null>(null);
  const lastFit = useRef(fitRequest);
  const pendingZoom = useRef<{ scale: number; left: number; top: number } | null>(null);
  const pinch = useRef<ReturnType<typeof touchPair> | null>(null);
  const touchZoomed = useRef(false);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    const frame = viewport.current;
    if (!frame) return;
    const measure = () => {
      setSize({
        width: frame.offsetWidth - frame.clientLeft * 2,
        height: frame.offsetHeight - frame.clientTop * 2,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame, { box: 'border-box' });
    return () => observer.disconnect();
  }, []);

  const aspect = size.width && size.height ? size.width / size.height : 1;
  const columns = Math.max(1, Math.min(wishes.length, Math.round(Math.sqrt(wishes.length * aspect * CELL_HEIGHT / CELL_WIDTH))));
  const width = columns * CELL_WIDTH;
  const height = Math.ceil(wishes.length / columns) * CELL_HEIGHT;
  const fit = size.width && size.height ? Math.min(1, (size.width - 2) / width, (size.height - 2) / height) : 1;
  const scale = zoom === null ? fit : Math.max(fit, zoom);

  useEffect(() => {
    if (lastFit.current === fitRequest) return;
    lastFit.current = fitRequest;
    pendingZoom.current = null;
    setZoom(null);
    viewport.current?.scrollTo(0, 0);
  }, [fitRequest]);

  useLayoutEffect(() => {
    const frame = viewport.current;
    const next = pendingZoom.current;
    if (!frame || !next || next.scale !== scale) return;
    frame.scrollTo(next.left, next.top);
    pendingZoom.current = null;
  });

  useEffect(() => {
    if (selected && !dialog.current?.open) dialog.current?.showModal();
  }, [selected]);

  const changeZoom = useCallback((factor: number, from: Point, to = from) => {
    const frame = viewport.current;
    if (!frame) return;
    const current = pendingZoom.current ?? { scale, left: frame.scrollLeft, top: frame.scrollTop };
    const nextScale = Math.min(MAX_SCALE, Math.max(fit, current.scale * factor));
    const ratio = nextScale / current.scale;
    const bounds = frame.getBoundingClientRect();
    const origin = { x: bounds.left + frame.clientLeft, y: bounds.top + frame.clientTop };
    const next = {
      scale: nextScale,
      left: (current.left + from.x - origin.x) * ratio - (to.x - origin.x),
      top: (current.top + from.y - origin.y) * ratio - (to.y - origin.y),
    };
    if (nextScale === scale) {
      frame.scrollTo(next.left, next.top);
      if (!pendingZoom.current) return;
      pendingZoom.current = null;
    } else {
      pendingZoom.current = next;
    }
    setZoom(nextScale);
  }, [fit, scale]);

  useEffect(() => {
    const frame = viewport.current;
    if (!frame) return;
    const boardTouches = (event: TouchEvent) => Array.from(event.touches)
      .filter(touch => touch.target instanceof Node && frame.contains(touch.target));

    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey || !event.cancelable) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.clientHeight : 1;
      changeZoom(Math.exp(event.deltaY * unit * -0.003), { x: event.clientX, y: event.clientY });
    };

    function startTouch(event: TouchEvent) {
      const touches = boardTouches(event);
      if (touches.length === 1) {
        touchZoomed.current = false;
        suppressClick.current = false;
      } else if (touches.length === 2) {
        if (event.cancelable) event.preventDefault();
        touchZoomed.current = true;
        suppressClick.current = true;
        pinch.current = touchPair(touches);
      }
    }

    function moveTouch(event: TouchEvent) {
      if (!touchZoomed.current) return;
      if (event.cancelable) event.preventDefault();
      const touches = boardTouches(event);
      if (touches.length !== 2 || !pinch.current) return;
      const previous = pinch.current;
      const next = touchPair(touches);
      pinch.current = next;
      if (previous.distance > 0 && next.distance > 0) {
        changeZoom(next.distance / previous.distance, previous.center, next.center);
      }
    }

    function finishTouch(event: TouchEvent) {
      const touches = boardTouches(event);
      pinch.current = touches.length === 2 ? touchPair(touches) : null;
      if (touchZoomed.current && event.cancelable) event.preventDefault();
    }

    frame.addEventListener('wheel', wheel, { passive: false });
    frame.addEventListener('touchstart', startTouch, { passive: false });
    frame.addEventListener('touchmove', moveTouch, { passive: false });
    frame.addEventListener('touchend', finishTouch, { passive: false });
    frame.addEventListener('touchcancel', finishTouch);
    return () => {
      frame.removeEventListener('wheel', wheel);
      frame.removeEventListener('touchstart', startTouch);
      frame.removeEventListener('touchmove', moveTouch);
      frame.removeEventListener('touchend', finishTouch);
      frame.removeEventListener('touchcancel', finishTouch);
    };
  }, [changeZoom]);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    suppressClick.current = false;
    const frame = event.currentTarget;
    drag.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      left: frame.scrollLeft, top: frame.scrollTop, moved: false,
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || event.pointerId !== start.id || (event.buttons & 1) === 0) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const frame = event.currentTarget;
    if (!start.moved) {
      if (Math.hypot(dx, dy) < 6) return;
      start.moved = true;
      suppressClick.current = true;
      frame.setPointerCapture(event.pointerId);
      frame.dataset.dragging = 'true';
    }
    frame.scrollLeft = start.left - dx;
    frame.scrollTop = start.top - dy;
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    drag.current = null;
    delete event.currentTarget.dataset.dragging;
  }

  function cancelDragClick(event: MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current || event.detail === 0) return;
    suppressClick.current = false;
    event.stopPropagation();
    event.preventDefault();
  }

  return (
    <div className="live-wishes-board">
      <p id={hintId} className="wishes-board-hint">Kéo để di chuyển. Giữ Ctrl rồi cuộn hoặc chụm, tách hai ngón tay để thu phóng. Chọn lời chúc để đọc đầy đủ.</p>

      <div
        className="wishes-viewport" id={boardId} ref={viewport} tabIndex={0}
        role="region" aria-label="Các lời chúc" aria-describedby={hintId}
        onPointerDown={startDrag} onPointerMove={moveDrag}
        onPointerUp={finishDrag} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}
        onClickCapture={cancelDragClick}
        onKeyDown={event => {
          if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
          const factor = event.key === '+' ? 1.3 : event.key === '-' ? 1 / 1.3 : 1;
          if (factor === 1) return;
          event.preventDefault();
          const frame = event.currentTarget;
          const bounds = frame.getBoundingClientRect();
          changeZoom(factor, {
            x: bounds.left + frame.clientLeft + frame.clientWidth / 2,
            y: bounds.top + frame.clientTop + frame.clientHeight / 2,
          });
        }}
      >
        <div className="wishes-canvas" style={{ width: width * scale, height: height * scale }}>
          <ul className="wishes-board" style={{
            gridTemplateColumns: `repeat(${columns}, ${CELL_WIDTH}px)`,
            gridAutoRows: CELL_HEIGHT,
            transform: `scale(${scale})`,
          }}>
            {wishes.map((wish) => (
              <li key={wish.id}>
                <button
                  type="button" className={'wish' + (wish.id === newId ? ' is-new' : '')}
                  data-tone={(seedFor(wish.id) >>> 24) % 10}
                  style={noteStyle(wish.id)} onClick={() => setSelected(wish)}
                  aria-haspopup="dialog" aria-label={'Đọc lời chúc của ' + wish.name}
                >
                  <strong className="wish-name">{wish.name}</strong>
                  <span className="wish-message">{wish.message}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <dialog className="wish-reader" ref={dialog} aria-labelledby={dialogTitle} onClose={() => setSelected(null)}>
        {selected && <>
          <div className="wish-reader-head">
            <h3 id={dialogTitle}>{selected.name}</h3>
            <form method="dialog"><button type="submit" autoFocus>Đóng</button></form>
          </div>
          <p className="wish-message">{selected.message}</p>
        </>}
      </dialog>
    </div>
  );
}
