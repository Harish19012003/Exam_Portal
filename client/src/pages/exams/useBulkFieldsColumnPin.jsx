import { useLayoutEffect, useState } from 'react';
import { Pin, PinOff } from 'lucide-react';
import React from 'react';

/** Pinned leading columns in the bulk fields table. */
export function useBulkFieldsColumnPin(tableRef) {
  const [pinCount, setPinCount] = useState(1);
  const [pinLefts, setPinLefts] = useState([]);

  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!table || pinCount == null) return undefined;
    const measure = () => {
      const ths = Array.from(table.querySelectorAll('thead th')).slice(0, 4);
      let left = 0;
      const lefts = ths.map((th) => {
        const at = left;
        left += th.getBoundingClientRect().width;
        return at;
      });
      setPinLefts((prev) =>
        prev.length === lefts.length && prev.every((v, i) => Math.abs(v - lefts[i]) < 0.5) ? prev : lefts,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(table);
    return () => observer.disconnect();
  }, [pinCount, tableRef]);

  const pinned = (colIdx, base = '') => {
    if (pinCount == null || colIdx > pinCount) return { className: base || undefined };
    return {
      className: `${base} is-pinned${colIdx === pinCount ? ' pin-edge' : ''}`.trim(),
      style: { left: pinLefts[colIdx] ?? 0 },
    };
  };

  const pinButton = (colIdx, label) => {
    const active = pinCount === colIdx;
    return (
      <button
        type="button"
        className={`exams-bulk-info-btn exams-bulk-pin-btn${active ? ' is-open' : ''}`}
        onClick={() => setPinCount(active ? null : colIdx)}
        aria-pressed={active}
        aria-label={active ? 'Unpin columns' : `Pin columns up to ${label}`}
        title={active ? 'Unpin columns' : `Pin columns up to ${label}`}
      >
        {active ? <PinOff size={13} /> : <Pin size={13} />}
      </button>
    );
  };

  return { pinCount, setPinCount, pinLefts, pinned, pinButton };
}