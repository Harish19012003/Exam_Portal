/**
 * Unique-import focus-date columns (extracted from dateShiftsConfig.js).
 */

export const FOCUS_TOTAL_CENTER_COLUMN_KEY = 'date_total_center';
export const FOCUS_MAX_ALL_DAY_COLUMN_KEY = 'date_max_all_day';
/** @deprecated use FOCUS_MAX_ALL_DAY_COLUMN_KEY */
export const FOCUS_EXAM_DATE_COLUMN_KEY = FOCUS_MAX_ALL_DAY_COLUMN_KEY;

/** Labels for Unique-import focus-date columns (sheet-style, e.g. 26-Oct-26 Total Center). */
export const focusDateColumnLabels = (dateTitle) => {
  const title = String(dateTitle || '').trim() || 'Selected date';
  return {
    totalCenter: `${title} Total Center`,
    maxAllDay: `${title} Max All Day`,
  };
};

export const isFocusDateField = (field) => {
  const kind = field?.focusDateColumn;
  if (kind === 'totalCenter' || kind === 'maxAllDay') return true;
  const key = String(field?.key || '');
  return key === FOCUS_TOTAL_CENTER_COLUMN_KEY || key === FOCUS_MAX_ALL_DAY_COLUMN_KEY;
};

const newFocusDateField = (kind) => {
  const isTotal = kind === 'totalCenter';
  return {
    id: `fld_${isTotal ? FOCUS_TOTAL_CENTER_COLUMN_KEY : FOCUS_MAX_ALL_DAY_COLUMN_KEY}_${Date.now().toString(36).slice(-5)}`,
    key: isTotal ? FOCUS_TOTAL_CENTER_COLUMN_KEY : FOCUS_MAX_ALL_DAY_COLUMN_KEY,
    label: isTotal ? 'Date Total Center' : 'Date Max All Day',
    dataType: 'number',
    required: false,
    layout: 'full',
    autoFill: 'none',
    focusDateColumn: kind,
  };
};

/**
 * Ensure Date Total Center / Date Max All Day exist and sit in this order:
 * count target → sum target → date_total_center → date_max_all_day
 */
export const ensureFocusDateFields = (
  fields = [],
  { countTargetKey = '', sumTargetKey = '' } = {},
) => {
  const countKey = String(countTargetKey || '').trim();
  const sumKey = String(sumTargetKey || '').trim();
  const wantTotal = Boolean(countKey);
  const wantMax = Boolean(sumKey);
  if (!wantTotal && !wantMax) {
    return { fields: Array.isArray(fields) ? fields : [], changed: false };
  }

  let list = Array.isArray(fields) ? fields.map((f) => ({ ...f })) : [];
  let changed = false;
  {
    const seen = new Set();
    const deduped = [];
    for (const f of list) {
      const k = String(f?.key || '').trim();
      if (k && seen.has(k)) {
        changed = true;
        continue;
      }
      if (k) seen.add(k);
      deduped.push(f);
    }
    list = deduped;
  }
  const byKey = () => new Map(list.map((f) => [f.key, f]));

  if (wantTotal && !byKey().has(FOCUS_TOTAL_CENTER_COLUMN_KEY)) {
    list.push(newFocusDateField('totalCenter'));
    changed = true;
  } else if (wantTotal) {
    list = list.map((f) => {
      if (f.key !== FOCUS_TOTAL_CENTER_COLUMN_KEY) return f;
      if (f.focusDateColumn === 'totalCenter' && f.dataType === 'number') return f;
      changed = true;
      return {
        ...f,
        focusDateColumn: 'totalCenter',
        dataType: f.dataType || 'number',
        label: f.label || 'Date Total Center',
      };
    });
  }

  if (wantMax && !byKey().has(FOCUS_MAX_ALL_DAY_COLUMN_KEY)) {
    list.push(newFocusDateField('maxAllDay'));
    changed = true;
  } else if (wantMax) {
    list = list.map((f) => {
      if (f.key !== FOCUS_MAX_ALL_DAY_COLUMN_KEY) return f;
      if (f.focusDateColumn === 'maxAllDay' && f.dataType === 'number') return f;
      changed = true;
      return {
        ...f,
        focusDateColumn: 'maxAllDay',
        dataType: f.dataType || 'number',
        label: f.label || 'Date Max All Day',
      };
    });
  }

  const blockKeys = [
    countKey,
    sumKey,
    wantTotal ? FOCUS_TOTAL_CENTER_COLUMN_KEY : '',
    wantMax ? FOCUS_MAX_ALL_DAY_COLUMN_KEY : '',
  ].filter(Boolean);
  const blockKeyList = [...new Set(blockKeys)];
  const map = new Map(list.map((f) => [f.key, f]));
  if (!blockKeyList.every((k) => map.has(k))) {
    return {
      fields: list.map((f, i) => ({ ...f, order: i + 1 })),
      changed,
    };
  }

  const blockSet = new Set(blockKeyList);
  let insertAt = 0;
  for (let i = 0; i < list.length; i += 1) {
    if (blockSet.has(list[i].key)) break;
    insertAt += 1;
  }
  const without = list.filter((f) => !blockSet.has(f.key));
  const blockFields = blockKeyList.map((k) => map.get(k));
  const next = [...without.slice(0, insertAt), ...blockFields, ...without.slice(insertAt)];
  if (next.some((f, i) => f.key !== list[i]?.key)) changed = true;

  return {
    fields: next.map((f, i) => ({ ...f, order: i + 1 })),
    changed,
  };
};

/** Force table column order for the Days Total / Max / date-focus block. */
export const orderFocusDateColumns = (
  columns = [],
  { countTargetKey = '', sumTargetKey = '' } = {},
) => {
  const blockKeys = [
    String(countTargetKey || '').trim(),
    String(sumTargetKey || '').trim(),
    FOCUS_TOTAL_CENTER_COLUMN_KEY,
    FOCUS_MAX_ALL_DAY_COLUMN_KEY,
  ].filter(Boolean);
  const blockKeyList = [...new Set(blockKeys)];
  const present = blockKeyList.filter((k) => columns.some((c) => c.key === k));
  if (present.length < 2) return columns;

  const blockSet = new Set(present);
  let insertAt = 0;
  for (let i = 0; i < columns.length; i += 1) {
    if (blockSet.has(columns[i].key)) break;
    insertAt += 1;
  }
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const without = columns.filter((c) => !blockSet.has(c.key));
  const block = present.map((k) => byKey.get(k)).filter(Boolean);
  return [...without.slice(0, insertAt), ...block, ...without.slice(insertAt)];
};