/**
 * Op/Guard Calling: same phone must not appear on two different center codes
 * for the same exam date. Same center, multiple slots — allowed.
 */

import {
  CALLING_DATE_ID_KEY,
  CENTER_CODE_KEY,
  EXAM_DATE_KEY,
} from '../constants/examViews.js';

/** Prefer configured phone columns; fall back to common Calling keys. */
const FALLBACK_PHONE_KEYS = [
  'biometric_operator_number',
  'frisking_guard_no',
  'cso_number',
];

/** Digits only; India mobiles → last 10 digits when +91 / 0-prefix. */
export const normalizeCallingPhone = (raw) => {
  const digits = String(raw ?? '').replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length >= 12 && digits.startsWith('91')) return digits.slice(-10);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(-10);
  if (digits.length > 10) return digits.slice(-10);
  return digits;
};

/** Common stored spellings for a targeted Mongo `$in` (avoids loading the whole date). */
export const callingPhoneValueVariants = (raw) => {
  const n = normalizeCallingPhone(raw);
  if (!n) return [];
  const out = new Set([n, String(raw ?? '').trim()].filter(Boolean));
  if (n.length === 10) {
    out.add(`0${n}`);
    out.add(`91${n}`);
    out.add(`+91${n}`);
    out.add(`+91 ${n}`);
    out.add(`${n.slice(0, 5)} ${n.slice(5)}`);
    out.add(`${n.slice(0, 5)}-${n.slice(5)}`);
  }
  return [...out];
};

export const callingPhoneFieldKeys = (fields = []) => {
  const fromType = (Array.isArray(fields) ? fields : [])
    .filter((f) => f && f.dataType === 'phone' && f.key)
    .map((f) => String(f.key));
  if (fromType.length) return [...new Set(fromType)];
  return [...FALLBACK_PHONE_KEYS];
};

export const callingPhoneFieldLabel = (fields = [], key) => {
  const f = (Array.isArray(fields) ? fields : []).find((x) => x?.key === key);
  return f?.label || key;
};

/** Stable date token: prefer calling_date_id, then exam_date text. */
export const callingDateToken = (values = {}, topDateId = '') => {
  const bag = values && typeof values === 'object' ? values : {};
  const fromId = String(bag[CALLING_DATE_ID_KEY] || topDateId || '').trim();
  if (fromId) return `id:${fromId.toLowerCase()}`;
  const fromTitle = String(bag[EXAM_DATE_KEY] || '').trim();
  if (fromTitle) return `d:${fromTitle.toLowerCase()}`;
  return '';
};

export const callingCenterToken = (values = {}, sortCenter = '') => {
  const bag = values && typeof values === 'object' ? values : {};
  const code = String(bag[CENTER_CODE_KEY] || sortCenter || '')
    .trim()
    .toLowerCase();
  return code;
};

/**
 * Find first conflict: same phone + same date + different center.
 * @param {object[]} rows — `{ id, values, date_id?, sort_center_code? }`
 * @param {object} candidate — merged values for the row being saved
 * @param {{ fields?: object[], excludeIds?: string[], phoneKeys?: string[] }} [opts]
 * @returns {null | { phoneKey, phone, center, otherCenter, dateLabel, otherId }}
 */
export const findCallingPhoneCenterConflict = (rows, candidate, opts = {}) => {
  const fields = opts.fields || [];
  const phoneKeys = opts.phoneKeys || callingPhoneFieldKeys(fields);
  const exclude = new Set((opts.excludeIds || []).map(String));
  const candBag = candidate && typeof candidate === 'object' ? candidate : {};
  const candDate = callingDateToken(candBag, opts.dateId);
  const candCenter = callingCenterToken(candBag, opts.sortCenterCode);
  if (!candDate || !candCenter) return null;

  for (const phoneKey of phoneKeys) {
    if (!(phoneKey in candBag) && !opts.checkAllPhones) continue;
    const phone = normalizeCallingPhone(candBag[phoneKey]);
    if (!phone) continue;

    for (const row of rows || []) {
      const id = String(row?.id || row?.rowId || '');
      if (id && exclude.has(id)) continue;
      const bag = row?.values && typeof row.values === 'object' ? row.values : {};
      const otherPhone = normalizeCallingPhone(bag[phoneKey]);
      if (!otherPhone || otherPhone !== phone) continue;
      const otherDate = callingDateToken(bag, row?.date_id || row?.dateId);
      if (!otherDate || otherDate !== candDate) continue;
      const otherCenter = callingCenterToken(bag, row?.sort_center_code);
      if (!otherCenter || otherCenter === candCenter) continue;
      return {
        phoneKey,
        phone: String(candBag[phoneKey] ?? phone).trim() || phone,
        center: candCenter,
        otherCenter,
        dateLabel: String(candBag[EXAM_DATE_KEY] || bag[EXAM_DATE_KEY] || candDate.replace(/^id:|^d:/, '')).trim(),
        otherId: id,
      };
    }
  }
  return null;
};

/**
 * Within a batch of new/updated Calling values, detect phone reused across centers same date.
 * @returns {null | { index, phoneKey, phone, center, otherCenter, dateLabel }}
 */
export const findCallingPhoneConflictInBatch = (valueRows, opts = {}) => {
  const fields = opts.fields || [];
  const phoneKeys = opts.phoneKeys || callingPhoneFieldKeys(fields);
  /** @type {Map<string, { center: string, index: number, phone: string, phoneKey: string, dateLabel: string }>} */
  const seen = new Map();

  for (let i = 0; i < (valueRows || []).length; i += 1) {
    const bag = valueRows[i] && typeof valueRows[i] === 'object' ? valueRows[i] : {};
    const date = callingDateToken(bag);
    const center = callingCenterToken(bag);
    if (!date || !center) continue;
    for (const phoneKey of phoneKeys) {
      const phone = normalizeCallingPhone(bag[phoneKey]);
      if (!phone) continue;
      const key = `${phoneKey}\0${phone}\0${date}`;
      const prev = seen.get(key);
      if (prev && prev.center !== center) {
        return {
          index: i,
          phoneKey,
          phone: String(bag[phoneKey] ?? phone).trim() || phone,
          center,
          otherCenter: prev.center,
          dateLabel: String(bag[EXAM_DATE_KEY] || date.replace(/^id:|^d:/, '')).trim(),
        };
      }
      if (!prev) {
        seen.set(key, {
          center,
          index: i,
          phone: String(bag[phoneKey] ?? phone).trim() || phone,
          phoneKey,
          dateLabel: String(bag[EXAM_DATE_KEY] || '').trim(),
        });
      }
    }
  }
  return null;
};

export const formatCallingPhoneConflictMessage = (conflict, fields = []) => {
  if (!conflict) return '';
  const label = callingPhoneFieldLabel(fields, conflict.phoneKey);
  const dateBit = conflict.dateLabel ? ` for ${conflict.dateLabel}` : ' on this exam date';
  return `${label} "${conflict.phone}" is already on center ${conflict.otherCenter}${dateBit}. The same number cannot be used at two centers on the same date.`;
};
