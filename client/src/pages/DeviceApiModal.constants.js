import {
  CalendarClock,
  Database,
  Globe,
  KeyRound,
  Layers,
} from 'lucide-react';
import { DEVICE_BULK_FETCH_TARGETS } from '@exam-view/shared';

export const DEFAULT_LOGIN_BODY = '{"username":"{{username}}","password":"{{password}}"}';
export const EMPTY_AUTH = {
  enabled: false,
  url: '',
  method: 'POST',
  headers: [],
  body: '{"username":"{{username}}","password":"{{password}}"}',
  username: '',
  password: '',
  tokenPath: 'token',
  tokenProperty: 'token',
};

export const guessLoginUrl = (dataUrl) => {
  try {
    return `${new URL(dataUrl).origin}/api/auth/login`;
  } catch {
    return '';
  }
};

export const EMPTY_AADHAAR_TYPES = { aadhaar: '', non_aadhaar: '' };
export const FALLBACK_AADHAAR_TYPES = {
  aadhaar: 'transactions',
  non_aadhaar: 'biometric_enrollments',
};

export const EMPTY = {
  url: '',
  method: 'GET',
  headers: [],
  properties: [],
  body: '',
  dataPath: '',
  mode: 'append',
  auth: { ...EMPTY_AUTH },
  schedule: { enabled: false, type: 'interval', intervalMinutes: 60, time: '09:00', days: [1], timezone: '' },
  examAadhaar: 'non_aadhaar',
  aadhaarTypes: { ...EMPTY_AADHAAR_TYPES },
};

export const METHOD_OPTIONS = ['GET', 'POST'];
export const AADHAAR_LABELS = ['Aadhaar', 'Non Aadhaar'];
export const AADHAAR_LABEL_BY_KEY = { aadhaar: 'Aadhaar', non_aadhaar: 'Non Aadhaar' };
export const AADHAAR_KEY_BY_LABEL = { Aadhaar: 'aadhaar', 'Non Aadhaar': 'non_aadhaar' };

export const resolveExamAadhaar = (value) =>
  String(value || '').trim().toLowerCase() === 'aadhaar' ? 'aadhaar' : 'non_aadhaar';
export const resolveAadhaarTypes = (raw) => {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    aadhaar: String(src.aadhaar || '').trim() || FALLBACK_AADHAAR_TYPES.aadhaar,
    non_aadhaar: String(src.non_aadhaar || '').trim() || FALLBACK_AADHAAR_TYPES.non_aadhaar,
  };
};

export const withTrainingTypeFromExam = (properties, examAadhaar, aadhaarTypes) => {
  const reportType = resolveAadhaarTypes(aadhaarTypes)[resolveExamAadhaar(examAadhaar)];
  let props = (Array.isArray(properties) ? properties : []).filter(
    (p) => String(p?.name || '').trim().toLowerCase() !== 'aadhaar',
  );
  const typeIdx = props.findIndex((p) => String(p?.name || '').trim().toLowerCase() === 'type');
  if (typeIdx >= 0) props[typeIdx] = { ...props[typeIdx], name: 'type', value: reportType };
  else props = [...props, { name: 'type', value: reportType }];
  return props;
};

export const FETCH_MODE_OPTIONS = [
  { value: 'append', label: 'Add new rows (skip ones already there)' },
  { value: 'replace', label: 'Replace all existing rows' },
];
export const FETCH_MODE_LABELS = FETCH_MODE_OPTIONS.map((o) => o.label);

export const readDarkMode = () =>
  document.documentElement.getAttribute('data-theme') === 'dark' || localStorage.getItem('theme') === 'dark';

export const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export const SCHEDULE_TYPES = [
  { value: 'interval', label: 'Every…' },
  { value: 'daily', label: 'Daily at' },
  { value: 'weekly', label: 'Weekly on' },
];

export const WEEKDAYS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

export const DAY_NAMES = { 0: 'Sunday', 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday' };

export const formatTime = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

export const describeSchedule = (sc) => {
  if (sc.type === 'daily') return `Runs every day at ${formatTime(sc.time)} (${sc.timezone})`;
  if (sc.type === 'weekly') {
    const names = WEEKDAYS.filter((d) => sc.days.includes(d.value)).map((d) => DAY_NAMES[d.value]);
    return `Runs every ${names.join(', ') || '…'} at ${formatTime(sc.time)} (${sc.timezone})`;
  }
  return `Runs every ${describeInterval(sc.intervalMinutes)}`;
};

export const MIN_INTERVAL = 5;
export const MAX_INTERVAL = 10080;
export const PRESETS = [
  { minutes: 5, label: '5 min' },
  { minutes: 10, label: '10 min' },
  { minutes: 15, label: '15 min' },
  { minutes: 20, label: '20 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 45, label: '45 min' },
  { minutes: 60, label: '1 hour' },
  { minutes: 360, label: '6 hours' },
  { minutes: 720, label: '12 hours' },
  { minutes: 1440, label: 'Daily' },
];

export const UNITS = [
  { value: 1, label: 'minutes' },
  { value: 60, label: 'hours' },
  { value: 1440, label: 'days' },
];

export const splitInterval = (minutes) => {
  const unit = [...UNITS].reverse().find((u) => minutes % u.value === 0) || UNITS[0];
  return { amount: minutes / unit.value, unit: unit.value };
};

export const describeInterval = (minutes) => {
  const { amount, unit } = splitInterval(minutes);
  const name = UNITS.find((u) => u.value === unit).label.replace(/s$/, '');
  return amount === 1 ? name : `${amount} ${name}s`;
};

export const formatWhen = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleString() : '';
};

export const unwrap = (res) => res.data?.data || res.data || {};
export const errorText = (err, fallback) => err.response?.data?.message || err.message || fallback;

export const ALL_TABS = [
  { id: 'login', label: 'Login', icon: KeyRound },
  { id: 'request', label: 'Request', icon: Globe },
  { id: 'import', label: 'Import', icon: Database },
  { id: 'reports', label: 'Fetch reports', icon: Layers },
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
];

export const REPORT_TABS = ALL_TABS.filter((t) => t.id !== 'login' && t.id !== 'reports');

export const defaultBulkSelection = () =>
  Object.fromEntries(DEVICE_BULK_FETCH_TARGETS.map((t) => [t.id, t.id === 'devices']));

export const SECRET_MASK_TEXT = '••••••••';
const SECRET_NAME_RE = /pass|token|secret|key|auth|credential/i;
export const isSecretName = (name) => SECRET_NAME_RE.test(String(name || ''));
export const isMaskedValue = (value) => String(value || '') === SECRET_MASK_TEXT;
export const VAR_RE = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
export const varsIn = (texts) => [...new Set(texts.flatMap((t) => [...String(t || '').matchAll(VAR_RE)].map((m) => m[1])))];