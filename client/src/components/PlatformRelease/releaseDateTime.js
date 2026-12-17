/** Normalize stored release date/time for `<input type="datetime-local" />` (YYYY-MM-DDTHH:mm). */
export function toDatetimeLocalValue(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s)) return s.slice(0, 16);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Compact display for chips / history / What’s new header. */
export function formatReleaseDateTime(raw) {
  const local = toDatetimeLocalValue(raw);
  if (!local) return String(raw || '').trim();
  const [date, time] = local.split('T');
  if (!time || time === '00:00') return date;
  return `${date} · ${time}`;
}
