import { consigneeRepository } from './consignee.repository.js';
import { assertUniqueBatch, assertUniqueValues, uniqueFields } from '../shared/unique-fields.js';

const uniqueSlice = async (fields) => {
  const keys = uniqueFields(fields).map((f) => f.key);
  if (!keys.length) return [];
  return consigneeRepository.listUniqueFieldSlice(keys);
};
import { applySequences, isSequenceField, stripSequenceKeys } from '../shared/sequence-fields.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { decodeConsignee, getCustomFields, pickCustomValues } from './consignee-fields.service.js';

const SEQUENCE_SCOPE = 'consignees';

const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

// Consignee ids are MongoDB ObjectIds (24 hex characters), kept as strings end to end.
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const toId = (value) => {
  const id = String(value ?? '').trim();
  if (!OBJECT_ID.test(id)) throw validationError('Invalid consignee id');
  return id;
};

const isBlank = (v) => v === undefined || v === null || v === '';

/** Validate + encode one consignee's custom values; `partial` skips the required check (updates). */
const prepare = (fields, input, { partial = false, prefix = '' } = {}) => {
  let values;
  try {
    values = pickCustomValues(fields, input);
  } catch (error) {
    throw error instanceof AppError ? validationError(`${prefix}${error.message}`) : error;
  }
  if (!partial) {
    const missing = fields.find((f) => f.required && !isSequenceField(f) && isBlank(values[f.key]));
    if (missing) throw validationError(`${prefix}${missing.label} is required`);
  }
  return values;
};

const requireFields = (fields) => {
  if (!fields.length) throw validationError('Add at least one consignee field before adding consignees');
};

export async function getAllConsignees() {
  const [rows, fields] = await Promise.all([consigneeRepository.findAll(), getCustomFields()]);
  return rows.map((row) => decodeConsignee(row, fields));
}

export async function getConsigneeById(id) {
  const consignee = await consigneeRepository.findById(toId(id));
  if (!consignee) throw new AppError('Consignee not found', 404, ERROR_CODES.NOT_FOUND);
  return decodeConsignee(consignee, await getCustomFields());
}

export async function createConsignee(input) {
  const fields = await getCustomFields();
  requireFields(fields);
  let values = prepare(fields, input);
  values = await applySequences(SEQUENCE_SCOPE, fields, values, { allowProvided: false });
  assertUniqueValues(fields, values, await uniqueSlice(fields));
  const id = await consigneeRepository.create(values);
  return getConsigneeById(id);
}

export async function updateConsignee(id, input, version) {
  const fields = await getCustomFields();
  const consigneeId = toId(id);
  let values = prepare(fields, input, { partial: true });
  values = stripSequenceKeys(fields, values);
  assertUniqueValues(fields, values, await uniqueSlice(fields), { excludeId: consigneeId });
  await consigneeRepository.update(consigneeId, values, version);
  return getConsigneeById(consigneeId);
}

export async function deleteConsignees(ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : [ids]).map((v) => String(v ?? '').trim()).filter((v) => OBJECT_ID.test(v)))];
  if (!list.length) throw validationError('No consignees to delete');
  return { success: true, deleted: await consigneeRepository.deleteMany(list) };
}

/** Wipe every consignee row (Bulk Import Replace). */
export async function deleteAllConsignees() {
  const deleted = await consigneeRepository.deleteAll();
  return { success: true, deleted: typeof deleted === 'number' ? deleted : Number(deleted?.deletedCount) || 0 };
}

/** Rows are objects keyed by field key. All-or-nothing; errors name the offending row. */
export async function importConsignees(rows, { ignoreExisting = false } = {}) {
  const fields = await getCustomFields();
  requireFields(fields);
  if (!Array.isArray(rows) || !rows.length) throw validationError('No rows to import');

  let prepared = rows.map((row, i) => prepare(fields, row, { prefix: `Row ${i + 1}: ` }));
  prepared = await applySequences(SEQUENCE_SCOPE, fields, prepared, { allowProvided: true });
  assertUniqueBatch(
    fields,
    prepared,
    ignoreExisting ? [] : await uniqueSlice(fields),
    { ignoreExisting },
  );
  const count = await consigneeRepository.createMany(prepared);
  return { success: true, count };
}
