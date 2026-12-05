import { locationRepository } from './location.repository.js';
import { assertUniqueBatch, assertUniqueValues, uniqueFields } from '../shared/unique-fields.js';

const uniqueSlice = async (fields) => {
  const keys = uniqueFields(fields).map((f) => f.key);
  if (!keys.length) return [];
  return locationRepository.listUniqueFieldSlice(keys);
};
import { applySequences, isSequenceField, stripSequenceKeys } from '../shared/sequence-fields.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { decodeLocation, getCustomFields, pickCustomValues } from './location-fields.service.js';

const SEQUENCE_SCOPE = 'locations';

const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

const OBJECT_ID = /^[a-f0-9]{24}$/i;

const toId = (value) => {
  const id = String(value ?? '').trim();
  if (!OBJECT_ID.test(id)) throw validationError('Invalid location id');
  return id;
};

const isBlank = (v) => v === undefined || v === null || v === '';

/** Validate + encode one location's custom values; `partial` skips the required check (updates). */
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
  if (!fields.length) throw validationError('Add at least one location field before adding locations');
};

export async function getAllLocations() {
  const [rows, fields] = await Promise.all([locationRepository.findAll(), getCustomFields()]);
  return rows.map((row) => decodeLocation(row, fields));
}

export async function getLocationById(id) {
  const location = await locationRepository.findById(toId(id));
  if (!location) throw new AppError('Location not found', 404, ERROR_CODES.NOT_FOUND);
  return decodeLocation(location, await getCustomFields());
}

export async function createLocation(input) {
  const fields = await getCustomFields();
  requireFields(fields);
  let values = prepare(fields, input);
  values = await applySequences(SEQUENCE_SCOPE, fields, values, { allowProvided: false });
  assertUniqueValues(fields, values, await uniqueSlice(fields));
  const id = await locationRepository.create(values);
  return getLocationById(id);
}

export async function updateLocation(id, input, version) {
  const fields = await getCustomFields();
  const locationId = toId(id);
  let values = prepare(fields, input, { partial: true });
  values = stripSequenceKeys(fields, values);
  assertUniqueValues(fields, values, await uniqueSlice(fields), { excludeId: locationId });
  await locationRepository.update(locationId, values, version);
  return getLocationById(locationId);
}

export async function deleteLocations(ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : [ids]).map((v) => String(v ?? '').trim()).filter((v) => OBJECT_ID.test(v)))];
  if (!list.length) throw validationError('No locations to delete');
  return { success: true, deleted: await locationRepository.deleteMany(list) };
}

/** Wipe every location row (Bulk Import Replace). */
export async function deleteAllLocations() {
  const deleted = await locationRepository.deleteAll();
  return { success: true, deleted: typeof deleted === 'number' ? deleted : Number(deleted?.deletedCount) || 0 };
}

/** Rows are objects keyed by field key. All-or-nothing; errors name the offending row. */
export async function importLocations(rows, { ignoreExisting = false } = {}) {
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
  const count = await locationRepository.createMany(prepared);
  return { success: true, count };
}
