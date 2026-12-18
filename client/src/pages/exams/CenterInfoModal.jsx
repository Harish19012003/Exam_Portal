import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Check, Copy, Sparkles } from 'lucide-react';
import { buildCenterInfoEntries, centerCodeFromRow } from './centerInfoPopup';
import './CenterInfoModal.css';

const isVisuallyBlank = (entry) => {
  if (entry?.blank) return true;
  const v = String(entry?.value || '').trim().toLowerCase();
  return !v || v === '—' || v === '-' || v === '(missing)' || v === 'missing' || v === 'n/a' || v === 'na';
};

function PopoverCaret({ placement }) {
  const side = placement === 'left' || placement === 'right';
  const paths = {
    right: 'M14 0 L14 24 L1.4 13.35 c-1.2-0.9-1.2-2.8 0-3.7 L14 0 Z',
    left: 'M0 0 L0 24 L12.6 13.35 c1.2-0.9 1.2-2.8 0-3.7 L0 0 Z',
    below: 'M0 14 L24 14 L13.35 1.4 c-0.9-1.2-2.8-1.2-3.7 0 L0 14 Z',
    above: 'M0 0 L24 0 L13.35 12.6 c-0.9 1.2-2.8 1.2-3.7 0 L0 0 Z',
  };
  return (
    <svg
      className="center-info-caret"
      width={side ? 14 : 24}
      height={side ? 24 : 14}
      viewBox={side ? '0 0 14 24' : '0 0 24 14'}
      aria-hidden="true"
    >
      <path d={paths[placement] || paths.right} />
    </svg>
  );
}

const buildShareText = (code, entries) => {
  const lines = [`Center ${code || '—'}`, ''];
  for (const entry of entries) {
    const blank = isVisuallyBlank(entry);
    lines.push(`${entry.label}: ${blank ? '—' : entry.value}`);
  }
  return lines.join('\n');
};

/** Pack grid slots so full-row keys take an entire row; others share 2-col. */
const packCenterInfoSlots = (entries, fullRowSet) => {
  let row = 0;
  let col = 0;
  const slots = [];
  for (const entry of entries) {
    const full = fullRowSet.has(entry.key);
    if (full) {
      if (col === 1) {
        row += 1;
        col = 0;
      }
      slots.push({ entry, row, col: 0, span: 2 });
      row += 1;
      col = 0;
    } else {
      slots.push({ entry, row, col, span: 1 });
      col += 1;
      if (col >= 2) {
        row += 1;
        col = 0;
      }
    }
  }
  const totalRows = Math.max(1, col === 0 ? row : row + 1);
  return { slots, totalRows };
};

/** PNG matching the live popover layout (grid cards or list rows). */
const renderCenterInfoCanvas = (code, entries, isDark, layout = 'grid', fullRowKeys = []) => {
  const isList = layout === 'list';
  const fullRowSet = new Set(Array.isArray(fullRowKeys) ? fullRowKeys : []);
  const pad = 14;
  const gap = isList ? 4 : 6;
  const cardH = isList ? 32 : 46;
  const headerH = 28;
  const progressH = 3;
  const footerH = 22;
  const width = isList ? 340 : 360;
  const halfW = (width - pad * 2 - gap) / 2;
  const fullW = width - pad * 2;
  const { slots, totalRows } = isList
    ? {
        slots: entries.map((entry, i) => ({ entry, row: i, col: 0, span: 1 })),
        totalRows: Math.max(entries.length, 1),
      }
    : packCenterInfoSlots(entries, fullRowSet);
  const gridH = totalRows * cardH + Math.max(0, totalRows - 1) * gap;
  const height = progressH + pad + headerH + 8 + gridH + 8 + footerH + pad;
  const canvas = document.createElement('canvas');
  const scale = Math.min(2, window.devicePixelRatio || 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);

  const bg = isDark ? '#1c1c1e' : '#ffffff';
  const ink = isDark ? '#f5f5f7' : '#0f172a';
  const muted = isDark ? '#a1a1a6' : '#64748b';
  const soft = isDark ? '#8e8e93' : '#94a3b8';
  const chip = isDark ? '#2c2c2e' : '#f4f4f5';
  const accent = getComputedStyle(document.documentElement)
    .getPropertyValue('--primary-color')
    .trim() || '#5c43fa';
  const filled = entries.filter((e) => !isVisuallyBlank(e)).length;
  const progress = entries.length ? filled / entries.length : 0;

  ctx.fillStyle = bg;
  roundRect(ctx, 0, 0, width, height, 16);
  ctx.fill();

  ctx.fillStyle = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
  ctx.fillRect(0, 0, width, progressH);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, Math.max(4, width * progress), progressH);

  let y = progressH + pad + 14;
  ctx.fillStyle = accent;
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('Center info', pad, y);

  if (code) {
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    const labelW = ctx.measureText('Center info').width;
    const codeText = String(code);
    ctx.font = '700 11px system-ui, -apple-system, sans-serif';
    const codeW = Math.min(ctx.measureText(codeText).width + 12, 112);
    const chipX = pad + labelW + 8;
    const chipY = y - 11;
    ctx.fillStyle = chip;
    roundRect(ctx, chipX, chipY, codeW, 18, 6);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.fillText(truncate(ctx, codeText, codeW - 12), chipX + 6, y);
  }

  y = progressH + pad + headerH + 8;
  slots.forEach((slot, i) => {
    const { entry, row, col, span } = slot;
    const blank = isVisuallyBlank(entry);
    const cardW = isList || span === 2 ? fullW : halfW;
    const x = pad + (isList ? 0 : col * (halfW + gap));
    const cy = y + row * (cardH + gap);

    if (isList) {
      if (i % 2 === 0) {
        ctx.fillStyle = chip;
        roundRect(ctx, x, cy, cardW, cardH, 8);
        ctx.fill();
      }
      const midY = cy + cardH / 2 + 4;
      ctx.fillStyle = muted;
      ctx.font = '550 12px system-ui, -apple-system, sans-serif';
      ctx.fillText(truncate(ctx, entry.label, cardW * 0.42), x + 10, midY);
      ctx.fillStyle = blank ? soft : ink;
      ctx.font = blank
        ? '500 12px system-ui, -apple-system, sans-serif'
        : '650 12px system-ui, -apple-system, sans-serif';
      const val = blank ? '—' : entry.value;
      const valText = truncate(ctx, val, cardW * 0.48);
      const valW = ctx.measureText(valText).width;
      ctx.fillText(valText, x + cardW - 10 - valW, midY);
      return;
    }

    ctx.fillStyle = blank ? chip : mixHex(accent, chip, 0.05);
    roundRect(ctx, x, cy, cardW, cardH, 10);
    ctx.fill();

    if (!blank) {
      ctx.fillStyle = accent;
      ctx.fillRect(x, cy + 8, 3, cardH - 16);
    }

    const textX = x + 10;
    ctx.fillStyle = muted;
    ctx.font = '650 10px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncate(ctx, String(entry.label || '').toUpperCase(), cardW - 20), textX, cy + 16);

    ctx.fillStyle = blank ? soft : ink;
    ctx.font = blank
      ? '500 12px system-ui, -apple-system, sans-serif'
      : '650 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(truncate(ctx, blank ? '—' : entry.value, cardW - 20), textX, cy + 34);
  });

  const footerY = height - pad - 4;
  const pill = `${filled}/${entries.length}`;
  ctx.font = '600 10px system-ui, -apple-system, sans-serif';
  const pillW = ctx.measureText(pill).width + 10;
  ctx.strokeStyle = isDark ? 'rgba(161,161,166,0.35)' : 'rgba(100,116,139,0.35)';
  ctx.lineWidth = 1;
  roundRect(ctx, pad, footerY - 12, pillW, 16, 8);
  ctx.stroke();
  ctx.fillStyle = muted;
  ctx.fillText(pill, pad + 5, footerY);

  return canvas;
};

/** Lightweight accent mix for filled cards (no CSS color-mix in canvas). */
const mixHex = (accent, base, amount) => {
  const parse = (hex) => {
    const h = String(hex || '').replace('#', '').trim();
    if (h.length === 3) {
      return [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16));
    }
    if (h.length >= 6) {
      return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    }
    return null;
  };
  const a = parse(accent);
  const b = parse(base.startsWith('#') ? base : null) || (base === '#2c2c2e' ? [44, 44, 46] : [244, 244, 245]);
  if (!a) return base;
  const m = amount;
  const rgb = a.map((v, i) => Math.round(v * m + b[i] * (1 - m)));
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
};

const canvasToPngBlob = (canvas) =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not create image'));
    }, 'image/png');
  });

/** Copy screenshot image to the system clipboard (paste into Slack, Docs, etc.). */
const copyCenterInfoPngToClipboard = async (code, entries, isDark, layout = 'grid', fullRowKeys = []) => {
  const canvas = renderCenterInfoCanvas(code, entries, isDark, layout, fullRowKeys);
  if (!canvas) throw new Error('Could not render image');
  const blob = await canvasToPngBlob(canvas);
  if (navigator.clipboard?.write && window.ClipboardItem) {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return;
  }
  // Fallback: download if clipboard image write is unavailable
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `center-${code || 'info'}.png`;
  a.click();
  URL.revokeObjectURL(a.href);
};

const truncate = (ctx, text, maxW) => {
  const s = String(text || '');
  if (ctx.measureText(s).width <= maxW) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) out = out.slice(0, -1);
  return `${out}…`;
};

const roundRect = (ctx, x, y, w, h, r) => {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
};

/**
 * Theme-aware Center Code callout. Field order follows preset fieldKeys.
 */
export function CenterInfoModal({
  open,
  row,
  anchor = null,
  fields = [],
  fieldKeys = [],
  layout = 'grid',
  fullRowKeys = [],
  isDarkMode = false,
  onClose,
}) {
  const viewLayout = layout === 'list' ? 'list' : 'grid';
  const fullRowSet = useMemo(
    () => new Set(Array.isArray(fullRowKeys) ? fullRowKeys.map(String) : []),
    [fullRowKeys],
  );
  const panelRef = useRef(null);
  const [pos, setPos] = useState(null);
  const [copied, setCopied] = useState(false);
  const [shotCopied, setShotCopied] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const onPointerDown = (e) => {
      if (panelRef.current?.contains(e.target)) return;
      onClose?.();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointerDown, true);
    };
  }, [open, onClose]);

  useLayoutEffect(() => {
    if (!open || !anchor) {
      setPos(null);
      return undefined;
    }

    const place = () => {
      const panel = panelRef.current;
      const pw = panel?.offsetWidth || 340;
      const ph = panel?.offsetHeight || 220;
      const gap = 16;
      const pad = 8;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const sidePreferred = vw >= 768;

      let top = 0;
      let left = 0;
      /** @type {'right' | 'left' | 'below' | 'above'} */
      let placement = 'below';

      if (sidePreferred) {
        const spaceRight = vw - pad - (anchor.right + gap);
        const spaceLeft = anchor.left - gap - pad;
        if (spaceRight >= pw || spaceRight >= spaceLeft) {
          left = anchor.right + gap;
          placement = 'right';
        } else {
          left = anchor.left - gap - pw;
          placement = 'left';
        }
        top = Math.min(Math.max(pad, anchor.top - 12), Math.max(pad, vh - pad - ph));
      } else {
        top = anchor.bottom + gap;
        if (top + ph > vh - pad && anchor.top - gap - ph >= pad) {
          top = anchor.top - gap - ph;
          placement = 'above';
        } else {
          top = Math.min(top, Math.max(pad, vh - pad - ph));
          placement = 'below';
        }
        left = Math.min(Math.max(pad, anchor.left), Math.max(pad, vw - pad - pw));
      }

      left = Math.min(Math.max(pad, left), Math.max(pad, vw - pad - pw));

      const caretLeft =
        placement === 'below' || placement === 'above'
          ? Math.min(Math.max(28, anchor.left + anchor.width / 2 - left), pw - 28)
          : undefined;
      const caretTop =
        placement === 'right' || placement === 'left'
          ? Math.min(Math.max(36, anchor.top + anchor.height / 2 - top), ph - 36)
          : undefined;

      setPos({ top, left, placement, caretLeft, caretTop });
    };

    place();
    const raf = requestAnimationFrame(place);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchor, row, fieldKeys, viewLayout]);

  useEffect(() => {
    if (!copied && !shotCopied) return undefined;
    const t = setTimeout(() => {
      setCopied(false);
      setShotCopied(false);
    }, 1600);
    return () => clearTimeout(t);
  }, [copied, shotCopied]);

  const code = centerCodeFromRow(row);
  const entries = useMemo(
    () => buildCenterInfoEntries(row, fields, fieldKeys),
    [row, fields, fieldKeys],
  );
  const filled = entries.filter((e) => !isVisuallyBlank(e)).length;
  const progress = entries.length ? Math.round((filled / entries.length) * 100) : 0;

  const handleCopy = async () => {
    const text = buildShareText(code, entries);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Fallback for older browsers
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
    }
  };

  const handleScreenshotCopy = async () => {
    try {
      await copyCenterInfoPngToClipboard(
        code,
        entries,
        isDarkMode,
        viewLayout,
        viewLayout === 'grid' ? [...fullRowSet] : [],
      );
      setShotCopied(true);
    } catch {
      // Ignore — browser may block clipboard without secure context / permission
    }
  };

  if (!open || !row) return null;

  return createPortal(
    <div
      ref={panelRef}
      className={`center-info-popover${isDarkMode ? ' is-dark' : ' is-light'}${
        pos?.placement ? ` is-${pos.placement}` : ''
      }${pos ? ' is-ready' : ''}`}
      data-layout={viewLayout}
      role="dialog"
      aria-modal="false"
      aria-labelledby="center-info-title"
      style={
        pos
          ? { top: pos.top, left: pos.left }
          : { top: 0, left: 0, visibility: 'hidden' }
      }
    >
      <span
        className="center-info-caret-wrap"
        aria-hidden="true"
        style={
          pos
            ? {
                ...(pos.caretLeft != null ? { left: pos.caretLeft } : null),
                ...(pos.caretTop != null ? { top: pos.caretTop } : null),
              }
            : undefined
        }
      >
        <PopoverCaret placement={pos?.placement || 'right'} />
      </span>

      <div className="center-info-bubble">
        <div
          className="center-info-progress"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Fields filled"
        >
          <span style={{ width: `${progress}%` }} />
        </div>

        <div className="center-info-body">
          <header className="center-info-head">
            <div className="center-info-brand">
              <Sparkles size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>Center info</span>
              {code ? (
                <h2 id="center-info-title" className="center-info-code-chip">
                  {code}
                </h2>
              ) : (
                <h2 id="center-info-title" className="visually-hidden">
                  Center details
                </h2>
              )}
            </div>
          </header>

          {entries.length > 0 ? (
            <ul className="center-info-actions" aria-label="Center fields">
              {entries.map((entry) => {
                const blank = isVisuallyBlank(entry);
                const fullRow = viewLayout === 'grid' && fullRowSet.has(entry.key);
                return (
                  <li key={entry.key} className={fullRow ? 'is-full-row' : undefined}>
                    <div className={`center-info-action${blank ? ' is-blank' : ''}`}>
                      <span className="center-info-action-label">{entry.label}</span>
                      <span
                        className="center-info-action-value"
                        title={blank ? undefined : entry.value}
                      >
                        {blank ? '—' : entry.value}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="center-info-empty">No fields selected for this popup.</p>
          )}

          {entries.length > 0 ? (
            <footer className="center-info-footer">
              <span className="center-info-filled-pill" title={`${filled} of ${entries.length} filled`}>
                {filled}/{entries.length}
              </span>
              <div className="center-info-footer-actions">
                <button
                  type="button"
                  className="center-info-icon-btn"
                  onClick={handleCopy}
                  aria-label={copied ? 'Copied' : 'Copy all details'}
                  title={copied ? 'Copied' : 'Copy all details'}
                >
                  {copied ? <Check size={15} strokeWidth={2.4} /> : <Copy size={15} strokeWidth={2.2} />}
                </button>
                <button
                  type="button"
                  className="center-info-icon-btn"
                  onClick={handleScreenshotCopy}
                  aria-label={shotCopied ? 'Screenshot copied' : 'Copy screenshot to clipboard'}
                  title={shotCopied ? 'Screenshot copied' : 'Copy screenshot to clipboard'}
                >
                  {shotCopied ? <Check size={15} strokeWidth={2.4} /> : <Camera size={15} strokeWidth={2.2} />}
                </button>
              </div>
            </footer>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
