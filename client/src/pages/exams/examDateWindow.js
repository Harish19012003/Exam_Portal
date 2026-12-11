import { DATE_LINK_TYPES, formatISODate } from './examFieldTypes';

export const EXAM_DATE_WINDOWS = [
  { id: 'all', label: 'All' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'today', label: 'Today' },
  { id: 'last7', label: 'Last 7 days' },
];

export const SCHEDULE_ROLE_OPTIONS = [
  { value: '', label: 'Not used for chips' },
  { value: 'start', label: 'Schedule start' },
  { value: 'end', label: 'Schedule end' },
];

const isDateField = (field) => DATE_LINK_TYPES.has(field?.dataType);

/**
 * Resolve schedule start/end from fields the user marked (scheduleRole).
 * No name/key heuristics — chips stay inactive until mapped.
 * @returns {{ startKey: string, endKey: string } | null}
 */
export const resolveExamScheduleFields = (fields = []) => {
  const dateFields = (fields || []).filter(isDateField);
  if (dateFields.length === 0) return null;

  const start = dateFields.find((f) => f.scheduleRole === 'start');
  const end = dateFields.find((f) => f.scheduleRole === 'end');

  if (start && end) return { startKey: start.key, endKey: end.key };
  if (start) return { startKey: start.key, endKey: start.key };
  if (end) return { startKey: end.key, endKey: end.key };
  return null;
};

/** Parse a cell value to local calendar day as yyyy-mm-dd, or ''. */
export const toDayKey = (value) => {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : formatISODate(value);
  }
  const s = String(value).trim();
  if (!s) return '';
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return formatISODate(d);
};

const addDays = (dayKey, delta) => {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return formatISODate(dt);
};

const cellDay = (row, key) => {
  if (!key) return '';
  const raw = row?.rawValues?.[key] ?? row?.values?.[key];
  return toDayKey(raw);
};

const normalizeSpan = (start, end) => {
  let s = start;
  let e = end;
  if (!s && !e) return null;
  if (!s) s = e;
  if (!e) e = s;
  if (s > e) {
    const tmp = s;
    s = e;
    e = tmp;
  }
  return { start: s, end: e };
};

/**
 * Classify one exam into a schedule window for Switch exam / ops lists.
 * Priority: today → upcoming → last7. Unscheduled / older → null.
 */
export const classifyExamScheduleWindow = (values = {}, fields = []) => {
  const schedule = resolveExamScheduleFields(fields);
  if (!schedule) return null;

  const span = normalizeSpan(
    toDayKey(values?.[schedule.startKey]),
    toDayKey(values?.[schedule.endKey]),
  );
  if (!span) return null;

  const today = formatISODate(new Date());
  const last7Start = addDays(today, -6);

  if (span.start <= today && today <= span.end) return 'today';
  if (span.start >= today) return 'upcoming';
  if (span.end >= last7Start && span.end <= today) return 'last7';
  return null;
};

/** Section order for Switch exam dropdown. */
export const EXAM_SWITCHER_WINDOWS = [
  { id: 'today', label: 'Today' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'last7', label: 'Last 7 days' },
];

/**
 * Filter DynamicTable exam rows by date window.
 * When no schedule roles are set, non-All windows are a no-op (show all).
 * Rows with no usable dates are hidden on non-All windows.
 */
export const filterRowsByDateWindow = (rows = [], fields = [], window = 'all') => {
  if (!window || window === 'all') return rows;

  const schedule = resolveExamScheduleFields(fields);
  if (!schedule) return rows;

  const today = formatISODate(new Date());
  const last7Start = addDays(today, -6);

  return (rows || []).filter((row) => {
    const span = normalizeSpan(cellDay(row, schedule.startKey), cellDay(row, schedule.endKey));
    if (!span) return false;

    // Upcoming: based on start date (today or later).
    if (window === 'upcoming') return span.start >= today;
    // Today: schedule span covers today.
    if (window === 'today') return span.start <= today && today <= span.end;
    // Last 7 days: based on end date falling in [today−6 … today].
    if (window === 'last7') return span.end >= last7Start && span.end <= today;
    return true;
  });
};
