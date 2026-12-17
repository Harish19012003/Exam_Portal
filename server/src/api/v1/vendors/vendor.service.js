import { vendorRepository } from './vendor.repository.js';
import { assertUniqueBatch, assertUniqueValues, uniqueFields } from '../shared/unique-fields.js';

const uniqueSlice = async (fields) => {
  const keys = uniqueFields(fields).map((f) => f.key);
  if (!keys.length) return [];
  return vendorRepository.listUniqueFieldSlice(keys);
};
import { applySequences, isSequenceField, stripSequenceKeys } from '../shared/sequence-fields.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { decodeVendor, getCustomFields, pickCustomValues } from './vendor-fields.service.js';

const SEQUENCE_SCOPE = 'vendors';

const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

// Vendor ids are MongoDB ObjectIds (24 hex characters), kept as strings end to end.
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const toId = (value) => {
  const id = String(value ?? '').trim();
  if (!OBJECT_ID.test(id)) throw validationError('Invalid vendor id');
  return id;
};

const isBlank = (v) => v === undefined || v === null || v === '';

/** Validate + encode one vendor's custom values; `partial` skips the required check (updates). */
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
  if (!fields.length) throw validationError('Add at least one vendor field before adding vendors');
};

export async function getAllVendors() {
  const [rows, fields] = await Promise.all([vendorRepository.findAll(), getCustomFields()]);
  return rows.map((row) => decodeVendor(row, fields));
}

export async function getVendorById(id) {
  const vendor = await vendorRepository.findById(toId(id));
  if (!vendor) throw new AppError('Vendor not found', 404, ERROR_CODES.NOT_FOUND);
  return decodeVendor(vendor, await getCustomFields());
}

export async function createVendor(input) {
  const fields = await getCustomFields();
  requireFields(fields);
  let values = prepare(fields, input);
  values = await applySequences(SEQUENCE_SCOPE, fields, values, { allowProvided: false });
  assertUniqueValues(fields, values, await uniqueSlice(fields));
  const id = await vendorRepository.create(values);
  return getVendorById(id);
}

export async function updateVendor(id, input, version) {
  const fields = await getCustomFields();
  const vendorId = toId(id);
  let values = prepare(fields, input, { partial: true });
  values = stripSequenceKeys(fields, values);
  assertUniqueValues(fields, values, await uniqueSlice(fields), { excludeId: vendorId });
  await vendorRepository.update(vendorId, values, version);
  return getVendorById(vendorId);
}

export async function deleteVendors(ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : [ids]).map((v) => String(v ?? '').trim()).filter((v) => OBJECT_ID.test(v)))];
  if (!list.length) throw validationError('No vendors to delete');
  return { success: true, deleted: await vendorRepository.deleteMany(list) };
}

/** Wipe every vendor row (Bulk Import Replace). */
export async function deleteAllVendors() {
  const deleted = await vendorRepository.deleteAll();
  return { success: true, deleted: typeof deleted === 'number' ? deleted : Number(deleted?.deletedCount) || 0 };
}

/** Rows are objects keyed by field key. All-or-nothing; errors name the offending row. */
export async function importVendors(rows, { ignoreExisting = false } = {}) {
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
  const count = await vendorRepository.createMany(prepared);
  return { success: true, count };
}
