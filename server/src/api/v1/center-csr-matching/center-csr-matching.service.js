import { centerCsrMatchingRepository } from './center-csr-matching.repository.js';
import { assertUniqueBatch, assertUniqueValues, uniqueFields } from '../shared/unique-fields.js';
import { applySequences, isSequenceField, stripSequenceKeys } from '../shared/sequence-fields.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { decodeRow, getCustomFields, pickCustomValues } from './center-csr-matching-fields.service.js';
import { enrichRowsWithLookups, stripLookupValues } from './center-csr-lookup.service.js';
import { enrichRowsWithSummaries } from './center-csr-summary.service.js';
import { invalidateCenterCsrListCache, listCenterCsrRows } from './center-csr-list.service.js';

const SEQUENCE_SCOPE = 'center_csr_matching';

const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

const OBJECT_ID = /^[a-f0-9]{24}$/i;

const toId = (value) => {
  const id = String(value ?? '').trim();
  if (!OBJECT_ID.test(id)) throw validationError('Invalid row id');
  return id;
};

const toExamId = (value) => {
  // Exam primary keys are string ids (e.g. exam_<ts>_<uuid>), not Mongo ObjectIds.
  const id = String(value ?? '').trim();
  if (!id) throw validationError('examId is required');
  return id;
};

const isBlank = (v) => v === undefined || v === null || v === '';

const writableFields = (fields) =>
  (Array.isArray(fields) ? fields : []).filter((f) => f?.dataType !== 'lookup');

const prepare = (fields, input, { partial = false, prefix = '' } = {}) => {
  let values;
  try {
    values = stripLookupValues(fields, pickCustomValues(writableFields(fields), input));
  } catch (error) {
    throw error instanceof AppError ? validationError(`${prefix}${error.message}`) : error;
  }
  if (!partial) {
    const missing = writableFields(fields).find(
      (f) => f.required && !isSequenceField(f) && isBlank(values[f.key]),
    );
    if (missing) throw validationError(`${prefix}${missing.label} is required`);
  }
  return values;
};

const requireFields = (fields) => {
  if (!fields.length) {
    throw validationError('Add at least one Center-CSR-Matching field before adding rows');
  }
};

export async function getAllRows(examId) {
  const id = toExamId(examId);
  const result = await listCenterCsrRows(id, { all: true });
  return result.rows;
}

export { listCenterCsrRows };

export async function getRowById(id) {
  const row = await centerCsrMatchingRepository.findById(toId(id));
  if (!row) throw new AppError('Center-CSR-Matching row not found', 404, ERROR_CODES.NOT_FOUND);
  const fields = await getCustomFields();
  const decoded = decodeRow(row, fields);
  const examId = String(decoded?.exam_id || '').trim();
  const [withLookups] = await enrichRowsWithLookups([decoded], fields, examId, { scoped: true });
  const [enriched] = await enrichRowsWithSummaries([withLookups || decoded], fields, examId, { scoped: true });
  return enriched || decoded;
}

export async function createRow(input, examId) {
  const fields = await getCustomFields();
  requireFields(fields);
  const scopedExamId = toExamId(examId);
  let values = prepare(fields, input);
  values = await applySequences(SEQUENCE_SCOPE, fields, values, { allowProvided: false });
  assertUniqueValues(fields, values, await centerCsrMatchingRepository.findByExamId(scopedExamId));
  const id = await centerCsrMatchingRepository.create({ ...values, exam_id: scopedExamId });
  invalidateCenterCsrListCache(scopedExamId);
  return getRowById(id);
}

const MAX_BULK_PATCH = 500;

export async function getRowsByIds(ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : []).map((id) => toId(id)))];
  if (!list.length) return [];
  const fields = await getCustomFields();
  const rows = await centerCsrMatchingRepository.findByIds(list);
  return rows.map((row) => decodeRow(row, fields));
}

/** Batch partial update for Bulk Import. Avoids reloading every exam row for each patch. */
export async function bulkPatchRows(patches, examId) {
  const fields = await getCustomFields();
  requireFields(fields);
  if (!Array.isArray(patches) || !patches.length) throw validationError('No rows to update');
  if (patches.length > MAX_BULK_PATCH) {
    throw validationError(`Update at most ${MAX_BULK_PATCH} rows at a time`);
  }
  const scopedExamId = String(examId || '').trim();
  const seen = new Set();
  const ids = patches.map((patch, i) => {
    const id = toId(patch?.id);
    if (seen.has(id)) throw validationError(`Row ${i + 1}: duplicate row id`);
    seen.add(id);
    return id;
  });
  const existing = await centerCsrMatchingRepository.findByIds(ids);
  const byId = new Map(existing.map((row) => [String(row.id), row]));
  if (existing.length !== ids.length) {
    throw new AppError('Center-CSR-Matching row not found', 404, ERROR_CODES.NOT_FOUND);
  }

  const prepared = patches.map((patch, i) => {
    const row = byId.get(ids[i]);
    const rowExamId = String(row.exam_id || '').trim();
    if (scopedExamId && rowExamId !== scopedExamId) {
      throw validationError(`Row ${i + 1}: row does not belong to this exam`);
    }
    let values = prepare(fields, patch?.values || {}, { partial: true, prefix: `Row ${i + 1}: ` });
    values = stripSequenceKeys(fields, values);
    return { id: ids[i], values, examId: rowExamId };
  });

  const uniq = uniqueFields(fields).map((f) => f.key);
  const examIds = [...new Set(prepared.map((row) => row.examId).filter(Boolean))];
  for (const scopeId of examIds) {
    const siblings = uniq.length ? await centerCsrMatchingRepository.listUniqueFieldSlice(scopeId, uniq) : [];
    prepared
      .filter((row) => row.examId === scopeId)
      .forEach((row) => {
        assertUniqueValues(fields, row.values, siblings, { excludeId: row.id });
        const sibling = siblings.find((item) => String(item.id) === row.id);
        if (!sibling) return;
        uniq.forEach((key) => {
          if (key in row.values) sibling[key] = row.values[key];
        });
      });
  }

  const updated = await centerCsrMatchingRepository.updateMany(
    prepared.map(({ id, values }) => ({ id, values })),
  );
  if (updated !== prepared.length) {
    throw new AppError('Some rows could not be updated. Refresh and try again.', 409, ERROR_CODES.CONFLICT_VERSION_MISMATCH);
  }
  examIds.forEach((id) => invalidateCenterCsrListCache(id));
  return { success: true, updated };
}

export async function updateRow(id, input, version) {
  const fields = await getCustomFields();
  const rowId = toId(id);
  const existing = await centerCsrMatchingRepository.findById(rowId);
  if (!existing) throw new AppError('Center-CSR-Matching row not found', 404, ERROR_CODES.NOT_FOUND);
  let values = prepare(fields, input, { partial: true });
  values = stripSequenceKeys(fields, values);
  const scopeId = String(existing.exam_id || '').trim();
  const siblings = scopeId
    ? await centerCsrMatchingRepository.findByExamId(scopeId)
    : [];
  assertUniqueValues(fields, values, siblings, { excludeId: rowId });
  await centerCsrMatchingRepository.update(rowId, values, version);
  invalidateCenterCsrListCache(scopeId);
  return getRowById(rowId);
}

export async function deleteRows(ids) {
  const list = [
    ...new Set(
      (Array.isArray(ids) ? ids : [ids])
        .map((v) => String(v ?? '').trim())
        .filter((v) => OBJECT_ID.test(v)),
    ),
  ];
  if (!list.length) throw validationError('No rows to delete');
  const deleted = await centerCsrMatchingRepository.deleteMany(list);
  invalidateCenterCsrListCache();
  return { success: true, deleted };
}

/** Wipe every CSR row for one exam (Bulk Import Replace). */
export async function deleteAllForExam(examId) {
  const scopedExamId = toExamId(examId);
  const deleted = await centerCsrMatchingRepository.deleteByExamId(scopedExamId);
  invalidateCenterCsrListCache(scopedExamId);
  return {
    success: true,
    deleted: typeof deleted === 'number' ? deleted : Number(deleted?.deletedCount) || 0,
  };
}

export async function importRows(rows, examId, { ignoreExisting = false } = {}) {
  const fields = await getCustomFields();
  requireFields(fields);
  const scopedExamId = toExamId(examId);
  if (!Array.isArray(rows) || !rows.length) throw validationError('No rows to import');

  let prepared = rows.map((row, i) => prepare(fields, row, { prefix: `Row ${i + 1}: ` }));
  prepared = await applySequences(SEQUENCE_SCOPE, fields, prepared, { allowProvided: true });
  {
    const uniq = uniqueFields(fields).map((f) => f.key);
    const existing =
      !ignoreExisting && uniq.length
        ? await centerCsrMatchingRepository.listUniqueFieldSlice(scopedExamId, uniq)
        : [];
    assertUniqueBatch(fields, prepared, existing, { ignoreExisting });
  }
  const stamped = prepared.map((row) => ({ ...row, exam_id: scopedExamId }));
  const count = await centerCsrMatchingRepository.createMany(stamped);
  invalidateCenterCsrListCache(scopedExamId);
  return { success: true, count };
}
