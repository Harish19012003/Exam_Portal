import { deviceRepository } from './device.repository.js';
import { assertUniqueBatch, assertUniqueValues, uniqueFields } from '../shared/unique-fields.js';
import { applySequences, isSequenceField, stripSequenceKeys } from '../shared/sequence-fields.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { decodeDevice, getCustomFields, pickCustomValues } from './device-fields.service.js';

const SEQUENCE_SCOPE = 'devices';

const validationError = (message) => new AppError(message, 400, ERROR_CODES.VALIDATION_ERROR);

// Device ids are MongoDB ObjectIds (24 hex characters), kept as strings end to end.
const OBJECT_ID = /^[a-f0-9]{24}$/i;

const toId = (value) => {
  const id = String(value ?? '').trim();
  if (!OBJECT_ID.test(id)) throw validationError('Invalid device id');
  return id;
};

const toExamId = (value) => {
  // Exam primary keys are string ids (e.g. exam_<ts>_<uuid>), not Mongo ObjectIds.
  const id = String(value ?? '').trim();
  if (!id) throw validationError('examId is required');
  return id;
};

const isBlank = (v) => v === undefined || v === null || v === '';

/** Validate + encode one device's custom values; `partial` skips the required check (updates). */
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
  if (!fields.length) throw validationError('Add at least one device field before adding devices');
};

export async function getAllDevices(examId) {
  const id = toExamId(examId);
  const [rows, fields] = await Promise.all([deviceRepository.findByExamId(id), getCustomFields()]);
  return rows.map((row) => decodeDevice(row, fields));
}

export async function getDeviceById(id) {
  const device = await deviceRepository.findById(toId(id));
  if (!device) throw new AppError('Device not found', 404, ERROR_CODES.NOT_FOUND);
  return decodeDevice(device, await getCustomFields());
}

export async function createDevice(input, examId) {
  const fields = await getCustomFields();
  requireFields(fields);
  const scopedExamId = toExamId(examId);
  let values = prepare(fields, input);
  values = await applySequences(SEQUENCE_SCOPE, fields, values, { allowProvided: false });
  {
    const uniq = uniqueFields(fields).map((f) => f.key);
    const siblings = uniq.length
      ? await deviceRepository.listUniqueFieldSlice(scopedExamId, uniq)
      : [];
    assertUniqueValues(fields, values, siblings);
  }
  const id = await deviceRepository.create({ ...values, exam_id: scopedExamId });
  return getDeviceById(id);
}

export async function updateDevice(id, input, version) {
  const fields = await getCustomFields();
  const deviceId = toId(id);
  const existing = await deviceRepository.findById(deviceId);
  if (!existing) throw new AppError('Device not found', 404, ERROR_CODES.NOT_FOUND);
  let values = prepare(fields, input, { partial: true });
  values = stripSequenceKeys(fields, values);
  const scopeId = String(existing.exam_id || '').trim();
  {
    const uniq = uniqueFields(fields).map((f) => f.key);
    const siblings =
      scopeId && uniq.length ? await deviceRepository.listUniqueFieldSlice(scopeId, uniq) : [];
    assertUniqueValues(fields, values, siblings, { excludeId: deviceId });
  }
  await deviceRepository.update(deviceId, values, version);
  return getDeviceById(deviceId);
}

export async function deleteDevices(ids) {
  const list = [...new Set((Array.isArray(ids) ? ids : [ids]).map((v) => String(v ?? '').trim()).filter((v) => OBJECT_ID.test(v)))];
  if (!list.length) throw validationError('No devices to delete');
  return { success: true, deleted: await deviceRepository.deleteMany(list) };
}

/** Rows are objects keyed by field key. All-or-nothing; errors name the offending row. */
export async function importDevices(rows, examId, { ignoreExisting = false } = {}) {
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
        ? await deviceRepository.listUniqueFieldSlice(scopedExamId, uniq)
        : [];
    assertUniqueBatch(fields, prepared, existing, { ignoreExisting });
  }
  const stamped = prepared.map((row) => ({ ...row, exam_id: scopedExamId }));
  const count = await deviceRepository.createMany(stamped);
  return { success: true, count };
}
