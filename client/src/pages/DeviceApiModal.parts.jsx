/**
 * DeviceApiModal.parts.jsx
 * ────────────────────────
 * Small, stateless (or near-stateless) presentational atoms extracted from
 * DeviceApiModal.jsx to keep that file focused on behaviour.
 *
 * Consumers should import directly from this file:
 *   import { InfoTip, Section, Switch } from './DeviceApiModal.parts';
 */
import React, { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';

// ─── Tooltip width (matches the value used in DeviceApiModal.css) ─────────────
const TIP_WIDTH = 280;

// ─── InfoTip ──────────────────────────────────────────────────────────────────
/**
 * A small (ℹ) button that shows an accessible tooltip on hover / click.
 * The tooltip is portalled to fixed positioning so it escapes overflow:hidden containers.
 */
export const InfoTip = ({ children, label = 'More information' }) => {
  const id = useId();
  const btnRef = useRef(null);
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const visible = hover || pinned;

  const place = () => {
    const r = btnRef.current?.getBoundingClientRect();
    if (!r) return;
    const left = Math.min(Math.max(8, r.left + r.width / 2 - TIP_WIDTH / 2), window.innerWidth - TIP_WIDTH - 8);
    setPos({ top: r.bottom + 6, left });
  };

  useEffect(() => {
    if (!visible) return undefined;
    place();
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setPinned(false);
        setHover(false);
      }
    };
    const close = () => setPinned(false);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('click', close);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('click', close);
      window.removeEventListener('resize', place);
    };
  }, [visible]);

  return (
    <span className="sv-api-tipwrap" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button
        ref={btnRef}
        type="button"
        className="sv-api-tipbtn"
        aria-label={label}
        aria-describedby={visible ? id : undefined}
        aria-expanded={pinned}
        onClick={(e) => {
          e.stopPropagation();
          setPinned((v) => !v);
        }}
        onFocus={() => setHover(true)}
        onBlur={() => setHover(false)}
      >
        <Info size={14} />
      </button>
      {visible && (
        <span id={id} role="tooltip" className="sv-api-tip" style={{ top: pos.top, left: pos.left, width: TIP_WIDTH }}>
          {children}
        </span>
      )}
    </span>
  );
};

// ─── Section ──────────────────────────────────────────────────────────────────
/**
 * One titled card of the form.
 * `action` sits at the right of the header (e.g. an on/off switch).
 * `tip` renders an InfoTip after the title.
 */
export const Section = ({ icon: Icon, title, hint, tip, action, children }) => (
  <section className="dv-api-section">
    <header className="dv-api-section-head">
      <span className="dv-api-section-icon" aria-hidden="true">
        <Icon size={16} />
      </span>
      <div className="dv-api-section-titles">
        <h3 className="sv-api-label">
          {title}
          {tip && <InfoTip>{tip}</InfoTip>}
        </h3>
        {hint && <p className="sv-api-muted">{hint}</p>}
      </div>
      {action}
    </header>
    {children ? <div className="dv-api-section-body">{children}</div> : null}
  </section>
);

// ─── Switch ───────────────────────────────────────────────────────────────────
/** Labelled toggle switch (wraps a checkbox with role="switch"). */
export const Switch = ({ label, checked, onChange }) => (
  <label className="sv-api-switch dv-api-switch">
    <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span className="sv-api-switch-track" aria-hidden="true" />
    <span className="dv-api-switch-text">{checked ? 'On' : 'Off'}</span>
  </label>
);
