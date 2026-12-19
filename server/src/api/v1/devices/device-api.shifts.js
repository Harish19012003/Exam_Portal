/**
 * Load Param shift rows from TrustView using the saved token.
 * exceldownload type=currentshift is rejected; the exam page uses
 * GET /api/exa/exastatus?type=shifts with header `token`.
 */
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { applyAuth, propValueByNames, request } from './device-api.fetch.js';
import { validationError } from './device-api.validate.js';
import { getCustomFields } from './device-fields.service.js';
import { deviceRepository } from './device.repository.js';
import { importDevices } from './device.service.js';

const SHIFT_TYPE_TS = /\b(training|mock|ts)\b/i;

const fieldKeyByAliases = (fields, aliases) => {
  const want = aliases.map((a) => String(a).toLowerCase());
  for (const field of fields || []) {
    const key = String(field?.key || '').trim();
    const label = String(field?.label || '').trim().toLowerCase();
    if (want.includes(key.toLowerCase()) || want.includes(label)) return key;
  }
  return '';
};

/** Training / Mock names are TS; every other TrustView shift is ES. */
export const shiftTypeFromName = (name) => (SHIFT_TYPE_TS.test(String(name || '')) ? 'TS' : 'ES');

const tidyShiftText = (value) => String(value || '').replace(/\s+/g, ' ').trim();

/**
 * Shift indicate keeps only Training / Mock / S / Scan.
 * TrustView names like "12 Dec'26 S1" must not put the date in this column.
 */
export const shiftIndicateFromName = (raw) => {
  const name = tidyShiftText(raw);
  if (!name) return '';

  const training = name.match(/\bTraining(?:\s*\d+)?\b/i);
  if (training) {
    const n = training[0].match(/\d+/);
    return n ? `Training ${n[0]}` : 'Training';
  }

  const mock = name.match(/\bMock(?:\s*\d+)?\b/i);
  if (mock) {
    const n = mock[0].match(/\d+/);
    return n ? `Mock ${n[0]}` : 'Mock';
  }

  const numberedScan = name.match(/\bS\s*(\d+)\s*Scan\b/i);
  if (numberedScan) return `S${numberedScan[1]} Scan`;
  if (/\bScan\b/i.test(name)) return 'Scan';

  const numberedShift = name.match(/\bS\s*(\d+)\b/i);
  if (numberedShift) return `S${numberedShift[1]}`;

  return name
    .replace(/^\d{1,2}\s+[A-Za-z]{3,9}'?\d{0,4}\s+/i, '')
    .replace(/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\s+/, '')
    .trim() || name;
};

const trustViewOrigin = (urlString) => {
  try {
    const url = new URL(urlString);
    if (!/(^|\.)trustview\.in$/i.test(url.hostname)) return '';
    return url.origin;
  } catch {
    return '';
  }
};

const parseJson = (text) => {
  try {
    return JSON.parse(String(text || ''));
  } catch {
    return null;
  }
};

/** Fetch the TrustView shift catalog for the saved Param token. */
export const fetchTrustViewShifts = async (config) => {
  const authed = await applyAuth(config);
  const origin = trustViewOrigin(authed.url);
  if (!origin) {
    throw validationError('Save a TrustView exceldownload URL on Param before loading shifts.');
  }
  const token = propValueByNames(authed.properties, ['token']);
  if (!token) throw validationError('Save a TrustView token first.');

  let res;
  try {
    res = await request({
      url: `${origin}/api/exa/exastatus?type=shifts`,
      method: 'GET',
      headers: [{ name: 'token', value: token }],
      properties: [],
      body: '',
    });
  } catch (error) {
    throw new AppError(`Could not load shifts: ${error.message}`, 502, ERROR_CODES.VALIDATION_ERROR);
  }

  const json = parseJson(res.text);
  if (res.status === 401 || res.status === 403) {
    throw new AppError(
      'TrustView rejected the token. Paste a fresh token, Save, then load shifts again.',
      502,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
  if (res.status < 200 || res.status >= 300) {
    const reason = json?.notify?.text || json?.message?.text || json?.Message || '';
    throw new AppError(
      `TrustView answered with HTTP ${res.status}${reason ? `: ${reason}` : ''}.`,
      502,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
  const shifts = Array.isArray(json?.shifts) ? json.shifts : [];
  if (!shifts.length) {
    throw validationError('TrustView returned no shifts for this token.');
  }
  return shifts.filter((row) => row && row.dummy !== true && String(row.id ?? '').trim());
};

/** Map TrustView shifts onto Param columns: Shift type, Shift code, Date, Shift indicate. */
export const mapTrustViewShiftsToParamRows = (shifts, fields) => {
  const typeKey = fieldKeyByAliases(fields, ['currentshift', 'shift type', 'type']);
  const codeKey = fieldKeyByAliases(fields, ['shift_code', 'shift code', 'shift id']);
  const dateKey = fieldKeyByAliases(fields, ['date']);
  const nameKey = fieldKeyByAliases(fields, ['shift', 'shift indicate', 'shift name']);
  if (!codeKey || !dateKey || !nameKey) {
    throw validationError(
      'Add Param columns Shift type, Shift code, Date, and Shift indicate before loading shifts.',
    );
  }
  return (shifts || []).map((row) => {
    const name = String(row.name || '').trim();
    const mapped = {
      [codeKey]: String(row.id ?? '').trim(),
      [dateKey]: String(row.date || '').trim(),
      [nameKey]: shiftIndicateFromName(name),
    };
    if (typeKey) mapped[typeKey] = shiftTypeFromName(name);
    return mapped;
  });
};

export const previewParamShiftsFromToken = async (config) => {
  const fields = await getCustomFields();
  const shifts = await fetchTrustViewShifts(config);
  const rows = mapTrustViewShiftsToParamRows(shifts, fields);
  const typeKey = fieldKeyByAliases(fields, ['currentshift', 'shift type', 'type']);
  const es = typeKey ? rows.filter((row) => row[typeKey] === 'ES').length : 0;
  const ts = typeKey ? rows.filter((row) => row[typeKey] === 'TS').length : 0;
  return {
    status: 200,
    itemCount: rows.length,
    importableRows: rows.length,
    responseKeys: ['shift_code', 'date', 'shift', 'currentshift'],
    matchedKeys: ['shift_code', 'date', 'shift', 'currentshift'],
    unmatchedKeys: [],
    fieldCount: fields.length,
    sample: rows.slice(0, 8),
    skippedShifts: [],
    shiftCounts: { es, ts, total: rows.length },
  };
};

/**
 * Replace this exam's Param rows with the token shift list.
 * `confirmReplace` is required when the exam already has Param rows.
 */
export const loadParamShiftsFromToken = async (config, examId, confirmReplace = false) => {
  const scopedExamId = String(examId || '').trim();
  if (!scopedExamId) throw validationError('examId is required');
  const fields = await getCustomFields();
  if (!fields.length) {
    throw validationError('Add Param shift columns before loading shifts from the token.');
  }

  const existing = await deviceRepository.findByExamId(scopedExamId);
  if (existing.length && !confirmReplace) {
    throw new AppError(
      'Loading shifts replaces the current Param rows for this exam. Confirm to continue.',
      409,
      ERROR_CODES.CONFLICT,
    );
  }

  const shifts = await fetchTrustViewShifts(config);
  const rows = mapTrustViewShiftsToParamRows(shifts, fields);
  const removedRaw = existing.length ? await deviceRepository.deleteByExamId(scopedExamId) : 0;
  const removed = typeof removedRaw === 'number' ? removedRaw : Number(removedRaw?.deletedCount) || 0;
  const { count } = await importDevices(rows, scopedExamId, { ignoreExisting: true });
  const typeKey = fieldKeyByAliases(fields, ['currentshift', 'shift type', 'type']);
  const es = typeKey ? rows.filter((row) => row[typeKey] === 'ES').length : 0;
  const ts = typeKey ? rows.filter((row) => row[typeKey] === 'TS').length : 0;
  return {
    success: true,
    imported: count,
    skipped: 0,
    removed,
    view: 'devices',
    shiftCounts: { es, ts, total: count },
  };
};
