/**
 * Schedule windows for cache gates — mirrors client examDateWindow.js
 * (scheduleRole on exam field config).
 */
import env from '../../../config/env.js';

const DATE_TYPES = new Set(['date', 'datetime']);

export const resolveExamScheduleFields = (fields = []) => {
  const dateFields = (fields || []).filter((f) => DATE_TYPES.has(f?.dataType));
  if (!dateFields.length) return null;

  const start = dateFields.find((f) => f.scheduleRole === 'start');
  const end = dateFields.find((f) => f.scheduleRole === 'end');
  if (start && end) return { startKey: start.key, endKey: end.key };
  if (start) return { startKey: start.key, endKey: start.key };
  if (end) return { startKey: end.key, endKey: end.key };
  return null;
};

/** Calendar day yyyy-mm-dd in the given IANA timezone. */
export const todayKeyInTz = (timeZone = env.CACHE_SCHEDULE_TZ, date = new Date()) => {
  try {
    // en-CA → YYYY-MM-DD
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    const d = date instanceof Date ? date : new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
};

export const toDayKey = (value) => {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : todayKeyInTz('UTC', value);
  }
  const s = String(value).trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const addDays = (dayKey, delta) => {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
};

/**
 * @returns {'today'|'upcoming'|'last7'|null}
 * Priority matches Switch exam: today → upcoming → last7.
 */
export const matchExamScheduleWindow = (values = {}, fields = [], now = new Date()) => {
  const schedule = resolveExamScheduleFields(fields);
  if (!schedule) return null;

  let start = toDayKey(values?.[schedule.startKey]);
  let end = toDayKey(values?.[schedule.endKey]);
  if (!start && !end) return null;
  if (!start) start = end;
  if (!end) end = start;
  if (start > end) {
    const tmp = start;
    start = end;
    end = tmp;
  }

  const today = todayKeyInTz(env.CACHE_SCHEDULE_TZ, now);
  const last7Start = addDays(today, -6);

  if (start <= today && today <= end) return 'today';
  if (start >= today) return 'upcoming';
  if (end >= last7Start && end <= today) return 'last7';
  return null;
};

/** Explore table/rows + exam detail Redis — Today + Upcoming + Last 7. */
export const isExamCacheEligible = (values, fields, now = new Date()) => {
  const window = matchExamScheduleWindow(values, fields, now);
  return window === 'today' || window === 'upcoming' || window === 'last7';
};

/** Alias — same hot windows as Explore table cache. */
export const isExamDetailCacheEligible = isExamCacheEligible;
