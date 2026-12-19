/**
 * Display names for assignee user ids. Seeded when the people picker loads / saves,
 * and when /users/assignable/resolve returns — so table cells never flash raw UUIDs.
 *
 * Name and user_code are stored separately so columns can choose:
 * - AM Name → "Zoha · ZOH9174"
 * - RM Name (and most others) → "Zoha" only
 */

type AssigneeLabelEntry = {
  name: string;
  code: string;
};

const entries = new Map<string, AssigneeLabelEntry>();
const listeners = new Set<() => void>();

const bump = () => {
  listeners.forEach((fn) => fn());
};

const looksLikeUserId = (value: string) =>
  /^[a-f0-9]{24}$/i.test(value) ||
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const splitPerson = (u: {
  name?: string;
  email?: string;
  user_code?: string | null;
}): AssigneeLabelEntry => ({
  name: String(u?.name || u?.email || '').trim(),
  code: String(u?.user_code || '').trim(),
});

/** Parse a previously formatted chip ("Name · CODE" or plain name) into parts. */
const parseDisplayLabel = (raw: string): AssigneeLabelEntry => {
  const s = String(raw || '').trim();
  if (!s) return { name: '', code: '' };
  const idx = s.lastIndexOf(' · ');
  if (idx > 0) {
    return {
      name: s.slice(0, idx).trim(),
      code: s.slice(idx + 3).trim(),
    };
  }
  return { name: s, code: '' };
};

export type FormatAssigneeOpts = {
  /** When true (default), append ` · user_code` when a code exists. */
  withCode?: boolean;
};

/** Name (+ optional code) for chips and closed picker summary. */
export const formatAssigneeDisplay = (
  u: {
    name?: string;
    email?: string;
    user_code?: string | null;
  },
  opts?: FormatAssigneeOpts,
): string => {
  const { name, code } = splitPerson(u);
  const withCode = opts?.withCode !== false;
  if (!name) return code;
  if (!withCode || !code) return name;
  return `${name} · ${code}`;
};

/**
 * AM Name keeps `Name · CODE` in the grid; RM / ZM / PM / VC show name only
 * so dual-tagged people match other RMs that have no user_code.
 */
export const assigneeFieldShowsCode = (field?: {
  key?: string;
  label?: string;
} | null): boolean => {
  const key = String(field?.key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_');
  const label = String(field?.label || '')
    .trim()
    .toLowerCase();
  if (key === 'am_name' || key === 'am' || /^am_?name$/.test(key)) return true;
  if (/^am(\s+name)?$/.test(label) || label.startsWith('am ')) return true;
  return false;
};

export const subscribeAssigneeLabels = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

const writeEntry = (id: string, next: AssigneeLabelEntry) => {
  if (!id) return false;
  const name = String(next.name || '').trim();
  const code = String(next.code || '').trim();
  if (!name && !code) return false;
  // Never store the raw id as its own "label".
  if (name && (name === String(id) || looksLikeUserId(name))) return false;
  const prev = entries.get(String(id));
  if (prev && prev.name === name && prev.code === code) return false;
  // Keep a previously known code if a name-only seed arrives later.
  const merged: AssigneeLabelEntry = {
    name: name || prev?.name || '',
    code: code || prev?.code || '',
  };
  if (!merged.name && !merged.code) return false;
  if (prev && prev.name === merged.name && prev.code === merged.code) return false;
  entries.set(String(id), merged);
  return true;
};

export const seedAssigneeLabel = (id: string, name: string) => {
  if (!id || !name) return;
  if (writeEntry(id, parseDisplayLabel(name))) bump();
};

export const seedAssigneeLabels = (
  list:
    | Record<string, string>
    | Array<{ id: string; name?: string; email?: string; user_code?: string | null }>
    | Record<string, { id?: string; name?: string; email?: string; user_code?: string | null }>,
) => {
  let any = false;
  if (Array.isArray(list)) {
    list.forEach((u) => {
      const id = String(u?.id || '');
      if (!id) return;
      if (writeEntry(id, splitPerson(u))) any = true;
    });
  } else if (list && typeof list === 'object') {
    Object.entries(list).forEach(([id, raw]) => {
      if (!id || raw == null) return;
      if (typeof raw === 'string') {
        if (writeEntry(id, parseDisplayLabel(raw))) any = true;
        return;
      }
      if (writeEntry(id, splitPerson(raw as { name?: string; email?: string; user_code?: string | null }))) {
        any = true;
      }
    });
  }
  if (any) bump();
};

export const getAssigneeLabel = (id: string, opts?: FormatAssigneeOpts): string | undefined => {
  if (!id) return undefined;
  const entry = entries.get(String(id));
  if (!entry) return undefined;
  return formatAssigneeDisplay(
    { name: entry.name, user_code: entry.code },
    opts,
  );
};

/** Reverse lookup: display chip text → user id (for save when the cell still shows a name). */
export const findAssigneeIdByLabel = (label: string): string | undefined => {
  const wanted = String(label || '').trim().toLowerCase();
  if (!wanted) return undefined;
  for (const [id, entry] of entries.entries()) {
    const withCode = formatAssigneeDisplay(
      { name: entry.name, user_code: entry.code },
      { withCode: true },
    ).toLowerCase();
    const nameOnly = formatAssigneeDisplay(
      { name: entry.name, user_code: entry.code },
      { withCode: false },
    ).toLowerCase();
    if (withCode === wanted || nameOnly === wanted) return id;
    if (entry.code && entry.code.toLowerCase() === wanted) return id;
  }
  return undefined;
};
