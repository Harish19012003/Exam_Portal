import { useCallback, useEffect, useRef, useState } from 'react';

/** Row reorder drag state + auto-scroll while dragging in the bulk fields grid. */
export function useBulkFieldsRowDrag(bodyRef) {
  const [dragRid, setDragRid] = useState(null);
  const [dragOverRid, setDragOverRid] = useState(null);
  const isFieldDraggingRef = useRef(false);
  const dragPointerYRef = useRef(null);
  const dragScrollRafRef = useRef(0);

  const stopFieldDragAutoScroll = useCallback(() => {
    if (dragScrollRafRef.current) {
      cancelAnimationFrame(dragScrollRafRef.current);
      dragScrollRafRef.current = 0;
    }
    dragPointerYRef.current = null;
  }, []);

  const tickFieldDragAutoScroll = useCallback(() => {
    dragScrollRafRef.current = 0;
    if (!isFieldDraggingRef.current) return;
    const el = bodyRef.current;
    const y = dragPointerYRef.current;
    if (!el || y == null) return;

    const EDGE = 48;
    const MAX_SPEED = 16;
    const rect = el.getBoundingClientRect();
    let dy = 0;
    if (y < rect.top + EDGE) {
      const t = Math.min(1, Math.max(0, 1 - (y - rect.top) / EDGE));
      dy = -Math.ceil(MAX_SPEED * t);
    } else if (y > rect.bottom - EDGE) {
      const t = Math.min(1, Math.max(0, 1 - (rect.bottom - y) / EDGE));
      dy = Math.ceil(MAX_SPEED * t);
    }
    if (dy) el.scrollTop += dy;

    dragScrollRafRef.current = requestAnimationFrame(tickFieldDragAutoScroll);
  }, [bodyRef]);

  const noteFieldDragPointer = useCallback(
    (clientY) => {
      if (!isFieldDraggingRef.current) return;
      dragPointerYRef.current = clientY;
      if (!dragScrollRafRef.current) {
        dragScrollRafRef.current = requestAnimationFrame(tickFieldDragAutoScroll);
      }
    },
    [tickFieldDragAutoScroll],
  );

  useEffect(
    () => () => {
      isFieldDraggingRef.current = false;
      stopFieldDragAutoScroll();
    },
    [stopFieldDragAutoScroll],
  );

  return {
    dragRid,
    setDragRid,
    dragOverRid,
    setDragOverRid,
    isFieldDraggingRef,
    stopFieldDragAutoScroll,
    noteFieldDragPointer,
  };
}