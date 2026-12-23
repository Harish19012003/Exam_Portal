import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { useFeedback } from '../../../feedback';
import { clampPct } from './healthFormat';

const TOOLTIP_DELAY_MS = 450;

const TONE_ICON = { ok: CheckCircle2, warn: AlertTriangle, err: XCircle };

export const StatusPill = ({ tone = 'ok', label }) => {
  const Icon = TONE_ICON[tone] || CheckCircle2;
  return (
    <span className={`sh-pill sh-pill--${tone}`}>
      <Icon size={14} aria-hidden="true" />
      {label}
    </span>
  );
};

export const InfoHint = ({ text }) => {
  const { show, dismissTooltip } = useFeedback();
  const timerRef = useRef(null);
  const shownRef = useRef(false);

  const cancel = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (shownRef.current) {
      shownRef.current = false;
      dismissTooltip();
    }
  };

  useEffect(() => cancel, []);

  const scheduleShow = (anchorX, anchorY) => {
    cancel();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      shownRef.current = true;
      show('tooltip.info', { message: text, anchorX, anchorY });
    }, TOOLTIP_DELAY_MS);
  };

  return (
    <span
      className="sh-info"
      aria-label={text}
      role="button"
      tabIndex={0}
      onMouseEnter={(e) => scheduleShow(e.clientX, e.clientY)}
      onMouseLeave={cancel}
      onFocus={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        scheduleShow(rect.left + rect.width / 2, rect.bottom);
      }}
      onBlur={cancel}
    >
      <Info size={13} aria-hidden="true" />
    </span>
  );
};

export const KpiCard = ({ title, hint, icon: Icon, tone = 'ok', value, unit, children }) => (
  <div className={`sh-card sh-card--${tone}`}>
    <div className="sh-card-head">
      <span className="sh-card-title">
        {title}
        {hint && <InfoHint text={hint} />}
      </span>
      {Icon && <Icon size={16} aria-hidden="true" />}
    </div>
    <div className="sh-card-value">
      {value}
      {unit && <small>{unit}</small>}
    </div>
    {children}
  </div>
);

export const Panel = ({ icon: Icon, title, meta, children, className = '' }) => (
  <section className={`sh-panel ${className}`}>
    <div className="sh-panel-head">
      <h3>
        {Icon && <Icon size={16} aria-hidden="true" />} {title}
      </h3>
      {meta}
    </div>
    {children}
  </section>
);

export const StatTile = ({ label, value, hint, tone }) => (
  <div className={`sh-stat ${tone ? `sh-stat--${tone}` : ''}`}>
    <span>
      {label}
      {hint && <InfoHint text={hint} />}
    </span>
    <strong>{value}</strong>
  </div>
);

export const Meter = ({ pct, tone = 'ok', label }) => (
  <div
    className="sh-progress"
    role="progressbar"
    aria-label={label}
    aria-valuenow={Math.round(clampPct(pct))}
    aria-valuemin={0}
    aria-valuemax={100}
  >
    <div className={`sh-bar-fill sh-bar-fill--${tone}`} style={{ width: `${clampPct(pct)}%` }} />
  </div>
);

export const CpuSparkline = ({ history = [], level }) => {
  const pts = Array.isArray(history) && history.length ? history : [0];
  const values = pts.length === 1 ? [pts[0], pts[0]] : pts;
  const w = 120;
  const h = 24;
  const pad = 2;
  const max = Math.max(100, ...values);
  const step = (w - pad * 2) / (values.length - 1);
  const coords = values.map((v, i) => {
    const x = pad + i * step;
    const y = h - pad - (Math.max(0, v) / max) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const line = coords.join(' ');
  const area = `${pad},${h - pad} ${line} ${(w - pad).toFixed(1)},${h - pad}`;
  return (
    <svg className="sh-sparkline" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={area} style={{ fill: level.fill }} />
      <polyline
        points={line}
        fill="none"
        style={{ stroke: level.stroke }}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

export const HealthSkeleton = () => (
  <div className="sh-root" aria-busy="true" aria-label="Loading system health">
    <div className="sh-skel sh-skel--bar" />
    <div className="sh-kpi-grid">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="sh-skel sh-skel--card" />
      ))}
    </div>
    <div className="sh-skel sh-skel--chart" />
  </div>
);
