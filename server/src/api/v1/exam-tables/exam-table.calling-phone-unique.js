/**
 * Calling rule: same phone number cannot sit on two different centers for one exam date.
 */

import {
  CALLING_DATE_ID_KEY,
  CENTER_CODE_KEY,
  EXAM_DATE_KEY,
  callingPhoneFieldKeys,
  findCallingPhoneCenterConflict,
  findCallingPhoneConflictInBatch,
  formatCallingPhoneConflictMessage,
  normalizeCallingPhone,
} from '@exam-view/shared';
import * as callingRepo from './exam-calling.repository.js';
import { validationError } from './exam-table.service.shared.js';

const dateIdFromValues = (values = {}) =>
  String(values[CALLING_DATE_ID_KEY] || values.date_id || '').trim();

/**
 * Assert merged Calling values do not reuse a phone on another center same date.
 * Single-cell path uses a targeted Mongo lookup (not a full-date hydrate).
 * @param {string} examId
 * @param {object[]} fields
 * @param {object} nextValues — full merged row values
 * @param {{ excludeIds?: string[], changedKeys?: string[] }} [opts]
 */
export const assertCallingPhoneNotOnOtherCenter = async (
  examId,
  fields,
  nextValues,
  opts = {},
) => {
  const allPhoneKeys = callingPhoneFieldKeys(fields);
  if (!allPhoneKeys.length) return;
  const bag = nextValues && typeof nextValues === 'object' ? nextValues : {};
  const changed = Array.isArray(opts.changedKeys) ? opts.changedKeys.map(String) : null;
  // Only validate phone columns that are being written (avoid blocking unrelated edits).
  const phoneKeys = changed
    ? allPhoneKeys.filter((k) => changed.includes(k))
    : allPhoneKeys.filter((k) => Object.prototype.hasOwnProperty.call(bag, k));
  if (!phoneKeys.length) return;

  const dateId = dateIdFromValues(bag);
  const centerCode = bag[CENTER_CODE_KEY];

  for (const phoneKey of phoneKeys) {
    const phone = bag[phoneKey];
    if (!normalizeCallingPhone(phone)) continue;
    const hit = await callingRepo.findOtherCenterWithPhone(examId, {
      dateId,
      phoneKeys: [phoneKey],
      phone,
      centerCode,
      excludeIds: opts.excludeIds || [],
    });
    if (!hit) continue;
    throw validationError(
      formatCallingPhoneConflictMessage(
        {
          phoneKey: hit.phoneKey || phoneKey,
          phone: String(phone).trim() || normalizeCallingPhone(phone),
          center: String(centerCode || '').trim().toLowerCase(),
          otherCenter: String(
            hit.values?.[CENTER_CODE_KEY] || hit.sort_center_code || '',
          )
            .trim()
            .toLowerCase(),
          dateLabel: String(bag[EXAM_DATE_KEY] || hit.values?.[EXAM_DATE_KEY] || dateId).trim(),
          otherId: hit.id,
        },
        fields,
      ),
    );
  }

  // No date_id (manual rows): fall back to a slim date-less scan once.
  if (!dateId) {
    const index = await callingRepo.listPhoneCenterIndex(examId, { phoneKeys });
    const conflict = findCallingPhoneCenterConflict(index, bag, {
      fields,
      phoneKeys,
      excludeIds: opts.excludeIds || [],
      checkAllPhones: true,
    });
    if (conflict) {
      throw validationError(formatCallingPhoneConflictMessage(conflict, fields));
    }
  }
};

/** Within-batch + against DB for bulk create. */
export const assertCallingPhoneBatch = async (examId, fields, valueRows) => {
  const phoneKeys = callingPhoneFieldKeys(fields);
  if (!phoneKeys.length || !valueRows?.length) return;

  const inBatch = findCallingPhoneConflictInBatch(valueRows, { fields, phoneKeys });
  if (inBatch) {
    throw validationError(
      `Row ${inBatch.index + 1}: ${formatCallingPhoneConflictMessage(inBatch, fields)}`,
    );
  }

  // Group by date_id for fewer Mongo reads.
  const byDate = new Map();
  valueRows.forEach((bag, index) => {
    const dateId = dateIdFromValues(bag);
    const key = dateId || `__nodate__:${index}`;
    if (!byDate.has(key)) byDate.set(key, []);
    byDate.get(key).push({ bag, index });
  });

  for (const [dateKey, items] of byDate) {
    const dateId = dateKey.startsWith('__nodate__') ? '' : dateKey;
    const index = await callingRepo.listPhoneCenterIndex(examId, { dateId, phoneKeys });
    for (const { bag, index: rowIndex } of items) {
      const conflict = findCallingPhoneCenterConflict(index, bag, {
        fields,
        phoneKeys,
        excludeIds: [],
        dateId,
        checkAllPhones: true,
      });
      if (conflict) {
        throw validationError(
          `Row ${rowIndex + 1}: ${formatCallingPhoneConflictMessage(conflict, fields)}`,
        );
      }
    }
  }
};

/**
 * Bulk patch / mass edit: merge each patch onto existing, assert, and check within batch.
 */
export const assertCallingPhonePatches = async (examId, fields, existingById, patches) => {
  const allPhoneKeys = callingPhoneFieldKeys(fields);
  if (!allPhoneKeys.length || !patches?.length) return;

  const mergedRows = [];
  const excludeFor = [];
  const keysPerRow = [];
  for (const p of patches) {
    const id = String(p?.id || '');
    const patchVals = p.values && typeof p.values === 'object' ? p.values : {};
    const touchedPhones = allPhoneKeys.filter((k) => Object.prototype.hasOwnProperty.call(patchVals, k));
    if (!touchedPhones.length) continue;
    const existing = existingById.get(id);
    const base = existing?.values && typeof existing.values === 'object' ? existing.values : {};
    const next = { ...base, ...patchVals };
    const existingDateId = existing?.dateId || existing?.date_id;
    if (existingDateId && !next[CALLING_DATE_ID_KEY]) {
      next[CALLING_DATE_ID_KEY] = existingDateId;
    }
    mergedRows.push(next);
    excludeFor.push(id);
    keysPerRow.push(touchedPhones);
  }
  if (!mergedRows.length) return;

  const phoneKeys = [...new Set(keysPerRow.flat())];
  const inBatch = findCallingPhoneConflictInBatch(mergedRows, { fields, phoneKeys });
  if (inBatch) {
    throw validationError(formatCallingPhoneConflictMessage(inBatch, fields));
  }

  const dateIds = [
    ...new Set(mergedRows.map((b) => dateIdFromValues(b)).filter(Boolean)),
  ];
  const indexes = new Map();
  if (!dateIds.length) {
    indexes.set('', await callingRepo.listPhoneCenterIndex(examId, { phoneKeys }));
  } else {
    for (const dateId of dateIds) {
      indexes.set(dateId, await callingRepo.listPhoneCenterIndex(examId, { dateId, phoneKeys }));
    }
  }

  for (let i = 0; i < mergedRows.length; i += 1) {
    const bag = mergedRows[i];
    const dateId = dateIdFromValues(bag);
    const index = indexes.get(dateId) || indexes.get('') || [];
    const conflict = findCallingPhoneCenterConflict(index, bag, {
      fields,
      phoneKeys: keysPerRow[i],
      excludeIds: [excludeFor[i]],
      dateId,
      checkAllPhones: true,
    });
    if (conflict) {
      throw validationError(formatCallingPhoneConflictMessage(conflict, fields));
    }
  }
};
