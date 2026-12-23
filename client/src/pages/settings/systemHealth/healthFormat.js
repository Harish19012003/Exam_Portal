export const formatUptime = (sec = 0) => {
  const s = Math.max(0, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) {return `${d}d ${h}h ${m}m`;}
  if (h > 0) {return `${h}h ${m}m`;}
  return `${m}m ${s % 60}s`;
};

export const formatTime = (iso) => {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
};

export const formatDateTime = (iso) => {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

export const formatAgo = (iso, now = Date.now()) => {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) {return '';}
  const sec = Math.max(0, Math.round((now - t) / 1000));
  if (sec < 60) {return `${sec}s ago`;}
  const min = Math.round(sec / 60);
  if (min < 60) {return `${min}m ago`;}
  const hr = Math.round(min / 60);
  if (hr < 48) {return `${hr}h ago`;}
  return `${Math.round(hr / 24)}d ago`;
};

export const formatNumber = (n) => (Number(n) || 0).toLocaleString();

export const clampPct = (n) => Math.min(100, Math.max(0, Number(n) || 0));

/** 'ok' | 'warn' | 'err' for a value where higher is worse. */
export const toneFor = (value, warnAt, errAt) => {
  const v = Number(value) || 0;
  if (v >= errAt) {return 'err';}
  if (v >= warnAt) {return 'warn';}
  return 'ok';
};

/** Process CPU % → level. Thresholds are for one Node process (one busy core ≈ 100%). */
export const cpuLevel = (pct) => {
  if (pct >= 85) {return { label: 'High', tone: 'err', stroke: '#dc2626', fill: 'rgba(239, 68, 68, 0.14)' };}
  if (pct >= 60) {return { label: 'Busy', tone: 'warn', stroke: '#d97706', fill: 'rgba(245, 158, 11, 0.16)' };}
  return { label: 'Normal', tone: 'ok', stroke: 'var(--primary-color, #5f6af7)', fill: 'var(--primary-light, rgba(95, 106, 247, 0.12))' };
};

export const STATUS_LABELS = {
  ok: 'All systems healthy',
  warning: 'Needs attention',
  degraded: 'Degraded',
};

export const BACKUP_LABELS = {
  ok: 'Recent',
  warn: 'Aging',
  stale: 'Stale',
  unconfigured: 'Not configured',
};
