/**
 * Configurable Aadhaar format check.
 * Field defs opt in with `aadhaarValidation`; keys and labels are not hardcoded.
 */

const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export const DEFAULT_AADHAAR_VALID_VALUE = 'Valid';
export const DEFAULT_AADHAAR_INVALID_VALUE = 'Not Valid';
export const AADHAAR_DIGIT_LIMIT = 12;

export const emptyAadhaarValidation = () => ({
  enabled: false,
  statusFieldKey: '',
  validValue: DEFAULT_AADHAAR_VALID_VALUE,
  invalidValue: DEFAULT_AADHAAR_INVALID_VALUE,
});

const digitsOnly = (raw) => String(raw ?? '').replace(/\D+/g, '');

/** True for Type Aadhaar, or any field with Aadhaar validation turned on. */
export const isAadhaarNumberField = (field) =>
  field?.dataType === 'aadhaar' || Boolean(normalizeAadhaarValidation(field?.aadhaarValidation));

/** Keep digits only and cap at 12 while the user is typing. */
export const constrainAadhaarTyping = (raw) =>
  digitsOnly(raw).slice(0, AADHAAR_DIGIT_LIMIT);

/**
 * Reject letters/symbols and values longer than 12 digits.
 * Spaces and hyphens are allowed (common grouping). Shorter numbers may save
 * and are marked Not Valid by the status column.
 */
export const aadhaarEntryError = (raw, label = 'Aadhaar') => {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const name = String(label || 'Aadhaar').trim() || 'Aadhaar';
  if (!/^[\d\s-]+$/.test(s)) return `${name}: enter digits only`;
  if (digitsOnly(s).length > AADHAAR_DIGIT_LIMIT) {
    return `${name}: enter at most 12 digits`;
  }
  return '';
};

export const aadhaarEntriesError = (fields, values) => {
  const bag = values && typeof values === 'object' ? values : {};
  for (const field of Array.isArray(fields) ? fields : []) {
    if (!isAadhaarNumberField(field) || !field?.key) continue;
    if (!Object.prototype.hasOwnProperty.call(bag, field.key)) continue;
    const err = aadhaarEntryError(bag[field.key], field.label || field.key);
    if (err) return err;
  }
  return '';
};

/** Store a valid Aadhaar cell as digits only (spaces/hyphens stripped). */
export const sanitizeAadhaarEntries = (fields, values) => {
  const next = { ...(values && typeof values === 'object' ? values : {}) };
  (Array.isArray(fields) ? fields : []).forEach((field) => {
    if (!isAadhaarNumberField(field) || !field?.key) return;
    if (!Object.prototype.hasOwnProperty.call(next, field.key)) return;
    const raw = next[field.key];
    if (raw == null || raw === '') return;
    next[field.key] = digitsOnly(raw);
  });
  return next;
};

const verhoeffOk = (digits) => {
  let c = 0;
  const reversed = digits.split('').reverse();
  for (let i = 0; i < reversed.length; i += 1) {
    const n = Number(reversed[i]);
    if (!Number.isInteger(n)) return false;
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][n]];
  }
  return c === 0;
};

/** True when the value is a 12-digit Aadhaar with a matching Verhoeff check digit. */
export const isValidAadhaarNumber = (raw) => {
  const digits = digitsOnly(raw);
  if (digits.length !== 12) return false;
  if (digits[0] === '0' || digits[0] === '1') return false;
  return verhoeffOk(digits);
};

export const normalizeAadhaarValidation = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!raw.enabled) return null;
  const statusFieldKey = String(raw.statusFieldKey || '').trim();
  const validValue = String(raw.validValue ?? DEFAULT_AADHAAR_VALID_VALUE).trim()
    || DEFAULT_AADHAAR_VALID_VALUE;
  const invalidValue = String(raw.invalidValue ?? DEFAULT_AADHAAR_INVALID_VALUE).trim()
    || DEFAULT_AADHAAR_INVALID_VALUE;
  return { enabled: true, statusFieldKey, validValue, invalidValue };
};

export const aadhaarStatusForValue = (raw, cfg) => {
  const conf = cfg && cfg.enabled ? cfg : normalizeAadhaarValidation(cfg);
  if (!conf) return '';
  const digits = digitsOnly(raw);
  if (!digits) return '';
  return isValidAadhaarNumber(digits) ? conf.validValue : conf.invalidValue;
};

const fieldList = (fields) => (Array.isArray(fields) ? fields : []);

/**
 * Write Valid / Not Valid onto configured status columns.
 * `changedKeys` limits work to patches that touch the Aadhaar or status field.
 */
export const applyAadhaarStatusToValues = (fields, values, { changedKeys } = {}) => {
  const next = { ...(values && typeof values === 'object' ? values : {}) };
  const changed = Array.isArray(changedKeys) ? new Set(changedKeys.map(String)) : null;
  fieldList(fields).forEach((field) => {
    const cfg = normalizeAadhaarValidation(field?.aadhaarValidation);
    if (!cfg || !field?.key) return;
    if (
      changed &&
      !changed.has(String(field.key)) &&
      !(cfg.statusFieldKey && changed.has(cfg.statusFieldKey))
    ) {
      return;
    }
    if (!cfg.statusFieldKey) return;
    next[cfg.statusFieldKey] = aadhaarStatusForValue(next[field.key], cfg);
  });
  return next;
};

/** Merge derived status keys into a patch so one save writes number + status. */
export const applyAadhaarStatusToPatch = (fields, currentValues, patch) => {
  const nextPatch = { ...(patch && typeof patch === 'object' ? patch : {}) };
  const applied = applyAadhaarStatusToValues(
    fields,
    { ...(currentValues || {}), ...nextPatch },
    { changedKeys: Object.keys(nextPatch) },
  );
  fieldList(fields).forEach((field) => {
    const cfg = normalizeAadhaarValidation(field?.aadhaarValidation);
    if (!cfg?.statusFieldKey) return;
    if (Object.prototype.hasOwnProperty.call(applied, cfg.statusFieldKey)) {
      nextPatch[cfg.statusFieldKey] = applied[cfg.statusFieldKey];
    }
  });
  return nextPatch;
};

export const aadhaarStatusFieldKeys = (fields) => {
  const keys = new Set();
  fieldList(fields).forEach((field) => {
    const cfg = normalizeAadhaarValidation(field?.aadhaarValidation);
    if (cfg?.statusFieldKey) keys.add(cfg.statusFieldKey);
  });
  return keys;
};
