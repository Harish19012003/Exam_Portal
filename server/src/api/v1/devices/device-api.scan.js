/**
 * Scan but not Enroll: download biometric_enrollments for the S1 and S2
 * shift ids saved on this tab, then store one row per centre.
 */
import { AppError } from '../../../core/errors.js';
import {
  ERROR_CODES,
  SCAN_BUT_NOT_ENROLL_VIEW,
  SCAN_COMPARE_TYPE,
  cleanScanText,
  compareIndexedShifts,
  createEnrollmentIndexer,
} from '@exam-view/shared';
import { StringDecoder } from 'node:string_decoder';
import { applyAuth, propValueByNames, requestStream } from './device-api.fetch.js';
import { validationError } from './device-api.validate.js';
import { deviceRepository } from './device.repository.js';
import { importDeviceTabRows, scanCompareDateForShifts } from './device-tab-import.service.js';

const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const DOWNLOAD_MAX_BYTES = 800 * 1024 * 1024;

/** One CSV line → cells. Enrollment downloads do not put line breaks inside quotes. */
const parseCsvLine = (line) => {
  const src = String(line ?? '');
  const row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else cell += c;
  }
  row.push(cell);
  return row;
};

const SHIFT1_NAMES = ['shift1', 's1', 'shift_1', 's1_shift'];
const SHIFT2_NAMES = ['shift2', 's2', 'shift_2', 's2_shift'];

const paramCell = (row, ...names) => {
  for (const name of names) {
    if (row && row[name] != null && String(row[name]).trim()) return String(row[name]).trim();
  }
  const lower = new Map(Object.entries(row || {}).map(([k, v]) => [String(k).toLowerCase(), v]));
  for (const name of names) {
    const value = lower.get(String(name).toLowerCase());
    if (value != null && String(value).trim()) return String(value).trim();
  }
  return '';
};

const indicateIs = (row, want) => {
  const indicate = paramCell(row, 'shift', 'Shift', 'SHIFT').replace(/\s+/g, ' ').trim();
  return indicate.toUpperCase() === want;
};

const propertyIndex = (properties, name) =>
  (Array.isArray(properties) ? properties : []).findIndex(
    (p) => String(p?.name || '').trim().toLowerCase() === name,
  );

/** Ensure the settings form always shows S1 / S2 shift id fields. */
export const withScanShiftProperties = (config) => {
  if (!config) return config;
  const properties = Array.isArray(config.properties) ? [...config.properties] : [];
  for (const name of ['shift1', 'shift2']) {
    if (propertyIndex(properties, name) < 0) properties.push({ name, value: '' });
  }
  return { ...config, properties };
};

/** Fill blank S1 / S2 fields from this exam’s Param shift indicate. */
export const withScanShiftIdsFromParam = async (config, examId) => {
  const next = withScanShiftProperties(config);
  if (!next || !String(examId || '').trim()) return next;
  const properties = [...next.properties];
  const fill = async (name, indicate) => {
    const index = propertyIndex(properties, name);
    if (index >= 0 && cleanScanText(properties[index]?.value)) return;
    const code = await paramShiftId(examId, indicate);
    if (!code) return;
    if (index >= 0) properties[index] = { ...properties[index], name, value: code };
    else properties.push({ name, value: code });
  };
  await fill('shift1', 'S1');
  await fill('shift2', 'S2');
  return { ...next, properties };
};

/** Use Param only when this exam has exactly one row for that Shift indicate. */
const paramShiftId = async (examId, indicate) => {
  const rows = await deviceRepository.findParamShiftSlice(String(examId || '').trim());
  const codes = [];
  for (const row of rows) {
    if (!indicateIs(row, indicate)) continue;
    const code = paramCell(row, 'shift_code', 'Shift_code', 'SHIFT_CODE');
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes.length === 1 ? codes[0] : '';
};

/** Settings win; blank fields fall back to this exam’s Param S1 / S2 shift codes. */
export const resolveScanShiftIds = async (config, examId) => {
  const saved1 = cleanScanText(propValueByNames(config?.properties, SHIFT1_NAMES));
  const saved2 = cleanScanText(propValueByNames(config?.properties, SHIFT2_NAMES));
  const shift1 = saved1 || (await paramShiftId(examId, 'S1'));
  const shift2 = saved2 || (await paramShiftId(examId, 'S2'));
  if (!shift1 || !shift2) {
    throw validationError(
      'Set S1 shift id and S2 shift id in Scan but not Enroll settings.',
    );
  }
  if (shift1 === shift2) {
    throw validationError('S1 shift id and S2 shift id must be different.');
  }
  return { shift1, shift2 };
};

const stripCompareQuery = (config) => ({
  ...config,
  properties: (config.properties || []).filter((p) => {
    const name = String(p?.name || '').trim().toLowerCase();
    return ![
      'type',
      'shift',
      'shiftid',
      'shift_id',
      'shift_code',
      'currentshift',
      'current_shift',
      'shift1',
      'shift2',
      's1',
      's2',
      'shift_1',
      'shift_2',
      's1_shift',
      's2_shift',
      'format',
    ].includes(name);
  }),
});

const downloadShiftIndex = async (config, shiftId, label) => {
  const properties = [
    ...stripCompareQuery(config).properties,
    { name: 'type', value: SCAN_COMPARE_TYPE },
    { name: 'shift', value: String(shiftId) },
    { name: 'format', value: 'csv' },
  ];
  const indexer = createEnrollmentIndexer(label);
  const decoder = new StringDecoder('utf8');
  let pending = '';
  const feed = (text) => {
    pending += text;
    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      indexer.pushCells(parseCsvLine(line));
    }
  };

  try {
    const result = await requestStream(
      { ...config, method: 'GET', properties },
      { appendQuery: true, timeoutMs: DOWNLOAD_TIMEOUT_MS, maxBytes: DOWNLOAD_MAX_BYTES },
      (chunk) => feed(decoder.write(chunk)),
    );
    feed(decoder.end());
    if (pending.trim()) indexer.pushCells(parseCsvLine(pending));
    if (result.status < 200 || result.status >= 300) {
      const reason = String(result.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      throw new AppError(
        `The API answered with HTTP ${result.status}${reason ? `: ${reason}` : ''}.`,
        502,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }
    const indexed = indexer.finish();
    if (!indexed.stats.rows) {
      throw validationError(`${label} (${shiftId}): enrollment download returned no rows.`);
    }
    return indexed;
  } catch (error) {
    if (error instanceof AppError && String(error.message || '').startsWith(`${label} (`)) throw error;
    if (error instanceof AppError) {
      throw new AppError(`${label} (${shiftId}): ${error.message}`, error.statusCode || 502, error.code);
    }
    throw new AppError(
      `${label} (${shiftId}): ${error.message || 'download failed'}`,
      502,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
};

const runTimeNow = () =>
  new Date().toLocaleString('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

/** Download both shifts and compare rolls. Does not write. */
export const previewScanButNotEnroll = async (config, examId) => {
  const scopedExamId = String(examId || '').trim();
  if (!scopedExamId) throw validationError('examId is required');
  const { shift1, shift2 } = await resolveScanShiftIds(config, scopedExamId);
  const date = await scanCompareDateForShifts(scopedExamId, shift1, shift2);
  const authed = await applyAuth(config);
  const s1 = await downloadShiftIndex(authed, shift1, 'Shift 1');
  const s2 = await downloadShiftIndex(authed, shift2, 'Shift 2');
  try {
    return {
      shift1,
      shift2,
      ...compareIndexedShifts({
        s1,
        s2,
        shift1Id: shift1,
        shift2Id: shift2,
        runTime: runTimeNow(),
        date,
      }),
    };
  } catch (error) {
    throw new AppError(error.message || 'Could not compare the two shifts.', 502, ERROR_CODES.VALIDATION_ERROR);
  }
};

export const runScanButNotEnrollSync = async (config, confirmReplace, examId) => {
  if (!confirmReplace) {
    throw new AppError(
      'Scan but not Enroll replace removes the previous comparison. Confirm to continue.',
      409,
      ERROR_CODES.CONFLICT,
    );
  }
  const compared = await previewScanButNotEnroll(config, examId);
  const { count, removed, collection } = await importDeviceTabRows(
    SCAN_BUT_NOT_ENROLL_VIEW,
    compared.rows,
    examId,
    { replace: true },
  );
  return {
    success: true,
    imported: count,
    skipped: 0,
    removed,
    view: SCAN_BUT_NOT_ENROLL_VIEW,
    enrollmentCollection: collection || 'device_scan_but_not_enroll',
    scanSummary: compared.summary,
    missingInShift2: compared.missingInShift2,
    missingInShift1: compared.missingInShift1,
  };
};
