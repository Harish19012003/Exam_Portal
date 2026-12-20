/**
 * device-api.fetch.js
 * ───────────────────
 * Network security, HTTP transport, CSV parsing, TrustView multi-shift logic.
 * No repository writes — only reads (Param shifts) and outbound HTTP calls.
 */
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { deviceRepository } from './device.repository.js';
import { validationError, isCurrentShiftFilterName } from './device-api.validate.js';

// ─── Transport limits ─────────────────────────────────────────────────────────
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

// ─── Private-address blocklist ────────────────────────────────────────────────
const blocked = new net.BlockList();
[
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.168.0.0', 16], ['192.0.0.0', 24], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
].forEach(([net_, prefix]) => blocked.addSubnet(net_, prefix, 'ipv4'));
[['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]].forEach(([net_, prefix]) =>
  blocked.addSubnet(net_, prefix, 'ipv6'),
);

const allowPrivate = () => String(process.env.DEVICE_API_ALLOW_PRIVATE || '').toLowerCase() === 'true';

const isBlockedAddress = (address) => {
  const family = net.isIP(address);
  if (!family) return true;
  // IPv4-mapped IPv6 (::ffff:10.0.0.1) is judged by its IPv4 part.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return blocked.check(mapped[1], 'ipv4');
  return blocked.check(address, family === 6 ? 'ipv6' : 'ipv4');
};

/** DNS lookup that refuses internal addresses; the connection uses the address that was checked. */
const safeLookup = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = addresses.filter((a) => allowPrivate() || !isBlockedAddress(a.address));
    if (!list.length) return callback(new Error('Requests to internal or private addresses are not allowed'));
    if (options?.all) return callback(null, list);
    return callback(null, list[0].address, list[0].family);
  });
};

// ─── TrustView URL detection ───────────────────────────────────────────────────
/**
 * TrustView `exceldownload` (same call as the operator-details sheet script):
 * `token` is the HTTP header, query params are the other variables (shift, type, …),
 * and `format=csv` is always sent so the body is CSV.
 */
export const isTrustViewExcelDownload = (urlString) => {
  try {
    const u = new URL(urlString);
    return /(^|\.)trustview\.in$/i.test(u.hostname) && /\/exceldownload\/?$/i.test(u.pathname);
  } catch {
    return false;
  }
};

// ─── Property interpolation ───────────────────────────────────────────────────
/** `{{NAME}}` in the URL, header values and body is replaced by the script property of that name. */
export const applyProperties = (config, { appendQuery = false } = {}) => {
  const props = new Map((config.properties || []).map((p) => [p.name, p.value]));
  const fill = (text, encode = (v) => v) =>
    String(text).replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g, (_, name) => {
      if (!props.has(name)) throw validationError(`Script property "${name}" is used but not defined`);
      return encode(props.get(name));
    });
  let url = fill(decodeURI(config.url), encodeURIComponent);
  let headers = (config.headers || []).map((h) => ({ ...h, value: fill(h.value) }));
  // GET data calls: script properties become query params (type, shift, date, …) unless already in the URL.
  if (appendQuery) {
    const parsed = new URL(url);
    const trustView = isTrustViewExcelDownload(url);
    const headerNames = new Set(headers.map((h) => h.name.toLowerCase()));
    for (const [name, value] of props) {
      if (value === undefined || value === null || String(value) === '') continue;
      // The sheet sends `headers: { token }`. A query-string token is what TrustView answers with 401.
      // Always use the Variables token — overwrite a stale static header if one was saved.
      if (trustView && name.toLowerCase() === 'token') {
        const idx = headers.findIndex((h) => h.name.toLowerCase() === 'token');
        if (idx >= 0) headers[idx] = { name: headers[idx].name || 'token', value: String(value) };
        else headers.push({ name: 'token', value: String(value) });
        headerNames.add('token');
        continue;
      }
      if (!parsed.searchParams.has(name)) parsed.searchParams.set(name, String(value));
    }
    if (trustView && !parsed.searchParams.has('format')) parsed.searchParams.set('format', 'csv');
    url = parsed.toString();
  }
  return { ...config, url, headers, body: fill(config.body || '') };
};

// ─── CSV parsing ──────────────────────────────────────────────────────────────
/** RFC-style CSV (quotes, escaped quotes, CR/LF), same role as Apps Script `Utilities.parseCsv`. */
const parseCsv = (text) => {
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; }
        else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.length > 1 || String(r[0] ?? '') !== '');
};

/** Header row + data rows → objects. Returns null when the text is not a CSV table. */
const csvToRecords = (text) => {
  const trimmed = String(text ?? '').trim();
  if (!trimmed || trimmed.startsWith('{') || trimmed.startsWith('[')) return null;
  const table = parseCsv(trimmed);
  if (table.length < 1) return null;
  const headers = table[0].map((h) => String(h ?? '').trim());
  if (headers.filter(Boolean).length < 2 || !headers.some((h) => /[A-Za-z]/.test(h))) return null;
  return table.slice(1).map((row) => {
    const obj = {};
    headers.forEach((h, i) => { if (h) obj[h] = row[i] ?? ''; });
    return obj;
  });
};

// ─── Low-level HTTP request ───────────────────────────────────────────────────
export const request = (rawConfig, opts = {}) =>
  new Promise((resolve, reject) => {
    const config = applyProperties(rawConfig, opts);
    const url = new URL(config.url);
    const lib = url.protocol === 'https:' ? https : http;
    const payload = config.method === 'POST' && config.body.trim() ? config.body : null;
    const headers = { ...Object.fromEntries(config.headers.map((h) => [h.name, h.value])) };
    const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : REQUEST_TIMEOUT_MS;
    const maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : MAX_RESPONSE_BYTES;
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'accept')) {
      headers.Accept = 'application/json, text/csv, */*';
    }
    if (payload !== null) {
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = lib.request(url, { method: config.method, headers, lookup: safeLookup, timeout: timeoutMs }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          req.destroy(new Error(`The API response is larger than ${Math.round(maxBytes / 1048576)} MB`));
          return;
        }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('The API did not respond in time')));
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });

/**
 * Stream a GET/POST body without buffering the whole response.
 * `onChunk` receives each Buffer. Error bodies are collected up to 8 KB.
 */
export const requestStream = (rawConfig, opts = {}, onChunk) =>
  new Promise((resolve, reject) => {
    const config = applyProperties(rawConfig, opts);
    const url = new URL(config.url);
    const lib = url.protocol === 'https:' ? https : http;
    const payload = config.method === 'POST' && config.body.trim() ? config.body : null;
    const headers = { ...Object.fromEntries(config.headers.map((h) => [h.name, h.value])) };
    const timeoutMs = Number(opts.timeoutMs) > 0 ? Number(opts.timeoutMs) : REQUEST_TIMEOUT_MS;
    const maxBytes = Number(opts.maxBytes) > 0 ? Number(opts.maxBytes) : MAX_RESPONSE_BYTES;
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'accept')) {
      headers.Accept = 'text/csv, application/json, */*';
    }
    if (payload !== null) {
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = lib.request(url, { method: config.method, headers, lookup: safeLookup, timeout: timeoutMs }, (res) => {
      const status = res.statusCode || 0;
      const ok = status >= 200 && status < 300;
      const errChunks = [];
      let errSize = 0;
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBytes) {
          req.destroy(new Error(`The API response is larger than ${Math.round(maxBytes / 1048576)} MB`));
          return;
        }
        if (!ok) {
          if (errSize < 8192) {
            errChunks.push(chunk);
            errSize += chunk.length;
          }
          return;
        }
        try {
          onChunk?.(chunk);
        } catch (error) {
          req.destroy(error);
        }
      });
      res.on('end', () =>
        resolve({
          status,
          text: ok ? '' : Buffer.concat(errChunks).toString('utf8'),
          bytes: size,
        }),
      );
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('The API did not respond in time')));
    req.on('error', reject);
    if (payload !== null) req.write(payload);
    req.end();
  });

// ─── Auth helpers ─────────────────────────────────────────────────────────────
const pickPath = (json, path) => {
  let node = json;
  for (const part of String(path).split('.')) {
    node = node != null && typeof node === 'object' ? node[part] : undefined;
  }
  return node;
};

const upsertProperty = (properties, name, value) => {
  const list = [...(properties || [])];
  const i = list.findIndex((p) => p.name === name);
  if (i >= 0) list[i] = { name, value };
  else list.push({ name, value });
  return list;
};

/** Merge login username/password into script properties so the login body can use {{username}} / {{password}}. */
const withLoginCredentials = (properties, auth) => {
  let list = [...(properties || [])];
  if (String(auth.username || '') !== '') list = upsertProperty(list, 'username', auth.username);
  if (String(auth.password || '') !== '') list = upsertProperty(list, 'password', auth.password);
  return list;
};

/** When login-first is on: call the login URL, read the token, then merge it into script properties. */
export const applyAuth = async (config) => {
  const auth = config.auth;
  if (!auth?.enabled) return config;

  let loginRes;
  try {
    loginRes = await request({
      url: auth.url,
      method: auth.method,
      headers: auth.headers || [],
      body: auth.body || '',
      properties: withLoginCredentials(config.properties, auth),
    });
  } catch (error) {
    throw new AppError(`Login request failed: ${error.message}`, 502, ERROR_CODES.VALIDATION_ERROR);
  }
  if (loginRes.status < 200 || loginRes.status >= 300) {
    throw new AppError(`Login answered with HTTP ${loginRes.status}`, 502, ERROR_CODES.VALIDATION_ERROR);
  }

  let json;
  try {
    json = JSON.parse(loginRes.text);
  } catch {
    throw new AppError('Login response is not valid JSON', 502, ERROR_CODES.VALIDATION_ERROR);
  }

  const token = pickPath(json, auth.tokenPath);
  if (token === undefined || token === null || String(token).trim() === '') {
    const hint = json?.message?.text || json?.Message || json?.notify?.text || json?.error || '';
    throw new AppError(
      `Login did not return a token at "${auth.tokenPath}"${hint ? `: ${String(hint).slice(0, 200)}` : ''}`,
      502,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }

  return {
    ...config,
    properties: upsertProperty(config.properties, auth.tokenProperty, String(token)),
  };
};

// ─── Single API call ──────────────────────────────────────────────────────────
/** Short human message from an error response body (JSON message fields, else the start of the text). */
const errorReason = (text) => {
  const raw = String(text || '').trim();
  if (!raw) return '';
  try {
    const j = JSON.parse(raw);
    const msg = [j?.message, j?.error?.message, j?.error, j?.notify?.text, j?.detail, j?.msg].find(
      (m) => typeof m === 'string' && m.trim(),
    );
    if (msg) return msg.trim().slice(0, 200);
  } catch {
    // not JSON — fall through to plain text
  }
  return /^\s*</.test(raw) ? '' : raw.replace(/\s+/g, ' ').slice(0, 200);
};

/** One download. `config` must already include a fresh login token when login-first is on. */
export const callApiOnce = async (config, limits = {}) => {
  let res;
  try {
    res = await request(config, { appendQuery: config.method === 'GET', ...limits });
  } catch (error) {
    throw new AppError(`API request failed: ${error.message}`, 502, ERROR_CODES.VALIDATION_ERROR);
  }
  if (res.status < 200 || res.status >= 300) {
    // Redirects are not followed on purpose: the target could point at an internal address.
    const reason = errorReason(res.text);
    const hint =
      res.status === 401 || res.status === 403
        ? ' Check the token, or open Shared connection (gear) and turn on Login first to get a fresh one.'
        : '';
    throw new AppError(
      `The API answered with HTTP ${res.status}${reason ? `: ${reason}` : ''}.${hint}`,
      502,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
  let json;
  const raw = String(res.text ?? '').trim();
  const invalidRequestHint =
    ' Usually the token is expired — turn on Login first (or paste a fresh token), Save, then try again.';
  try {
    json = JSON.parse(raw);
  } catch {
    const records = csvToRecords(res.text);
    if (records) json = records;
    else {
      const plain = raw && raw.length <= 300 && !/^\s*</.test(raw) ? raw.replace(/\s+/g, ' ') : '';
      if (/invalid request/i.test(plain)) {
        throw new AppError(
          `The API answered: Invalid Request.${invalidRequestHint}`,
          502,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }
      throw new AppError(
        plain ? `The API answered: ${plain}.` : 'The API response is not valid JSON or CSV',
        502,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }
  }
  // TrustView sometimes returns JSON { message: "Invalid Request" } instead of plain text.
  if (json && typeof json === 'object' && !Array.isArray(json)) {
    const msg = errorReason(raw) || String(json.message || json.error || json.Message || '').trim();
    if (/invalid request/i.test(msg) || /invalid request/i.test(raw)) {
      throw new AppError(
        `The API answered: ${msg || 'Invalid Request'}.${invalidRequestHint}`,
        502,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }
  }
  return { status: res.status, json };
};

// ─── Shift-query helpers ──────────────────────────────────────────────────────
/** Query params that carry a shift id to TrustView (`currentshift` is a filter only — see sheet script). */
const isShiftQueryParamName = (name) =>
  /^(shift|shiftid|shift_id|shift_code)$/i.test(String(name || '').trim());

/** Sheet: blank or "bank" → process every ES row. */
const CURRENT_SHIFT_ALL_VALUE = 'bank';

/**
 * Sheet Param column A for reports that compile ES rows
 * (Stats Center `centre`, Sync Pending `pending_sync_status`, …).
 */
export const ES_PARAM_ROW_KEY = 'ES';

/** Training sheet: only Param rows whose Shift type is TS. */
export const TS_PARAM_ROW_KEY = 'TS';

/**
 * TrustView types that compile Param ES shift rows when currentshift is blank/bank.
 * Stats Center, Sync Pending, CSR, Oprsummary (+ related reports).
 */
const ES_REPORT_TYPES = new Set(['centre', 'pending_sync_status', 'csr', 'operator_details']);

/** Harry_DD sheet: blank/bank currentshift → first ES shift only (not every Param shift). */
const FIRST_ES_ONLY_REPORT_TYPES = new Set(['datadownload']);

/**
 * Optional TrustView `type` values that return the full shift catalog in one CSV
 * (no `shift=` loop). `currentshift` is NOT one of these — that name is the Param
 * column for Shift type (ES/TS), and TrustView rejects type=currentshift.
 */
const PARAM_CATALOG_TYPES = new Set(['param', 'shiftlist', 'shift_list', 'shiftmaster']);

/** Read a property value by any of the given names (case-insensitive). */
export const propValueByNames = (properties, names) => {
  const want = new Set(names.map((n) => String(n).toLowerCase()));
  for (const p of Array.isArray(properties) ? properties : []) {
    const name = String(p?.name || '').trim().toLowerCase();
    if (want.has(name)) return String(p?.value ?? '').trim();
  }
  return '';
};

export const isCurrentShiftAll = (value) => {
  const v = String(value || '').trim();
  return v === '' || v.toLowerCase() === CURRENT_SHIFT_ALL_VALUE;
};

const urlHasFilledShiftQuery = (urlString) => {
  try {
    const params = new URL(urlString).searchParams;
    for (const key of params.keys()) {
      if (isShiftQueryParamName(key) && String(params.get(key) || '').trim()) return true;
    }
  } catch {
    // ignore
  }
  return false;
};

const paramCell = (row, ...names) => {
  for (const name of names) {
    if (row && Object.prototype.hasOwnProperty.call(row, name) && row[name] != null && String(row[name]).trim() !== '') {
      return String(row[name]).trim();
    }
  }
  // Case-insensitive fallback for oddly cased keys.
  const lower = new Map(Object.entries(row || {}).map(([k, v]) => [String(k).toLowerCase(), v]));
  for (const name of names) {
    const v = lower.get(String(name).toLowerCase());
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
};

// ─── Param-shift helpers ──────────────────────────────────────────────────────
/**
 * Param (`device_param`) shifts for this exam — shift code + Date / Shift indicate for stamping.
 * When `rowKey` is set (e.g. "ES" for centre), only those Shift-type rows are used.
 * @returns {Promise<Array<{ code: string, date: string, shift: string }>>}
 */
const savedParamShifts = async (examId = '', { rowKey = '' } = {}) => {
  const scoped = String(examId || '').trim();
  // Projected shift fields only — never load full Param docs or the whole collection.
  const rows = await deviceRepository.findParamShiftSlice(scoped);
  const wantKey = String(rowKey || '').trim().toUpperCase();
  const shifts = [];
  const seen = new Set();
  const pushShift = (row) => {
    const code = paramCell(row, 'shift_code', 'Shift_code', 'SHIFT_CODE');
    if (!code || seen.has(code)) return;
    seen.add(code);
    shifts.push({
      code,
      date: paramCell(row, 'date', 'Date', 'DATE'),
      shift: paramCell(row, 'shift', 'Shift', 'SHIFT'),
    });
  };
  if (wantKey) {
    for (const row of rows) {
      const type = paramCell(row, 'currentshift', 'Currentshift', 'CURRENTSHIFT').toUpperCase();
      if (type === wantKey) pushShift(row);
    }
    // Older Param imports may lack Shift type — fall back to every shift code.
    if (!shifts.length) { for (const row of rows) pushShift(row); }
  } else {
    for (const row of rows) pushShift(row);
  }
  return shifts;
};

/** Stamp Param Date + Shift indicate onto TrustView rows (fixed report-tab columns). */
const stampParamContext = (rows, meta) => {
  if (!meta || !Array.isArray(rows)) return rows;
  const date = String(meta.date ?? '');
  const shift = String(meta.shift ?? '');
  return rows.map((row) => ({
    ...(row && typeof row === 'object' && !Array.isArray(row) ? row : {}),
    date,
    shift,
  }));
};

/** Drop filter-only vars and any prior shift query; inject `shift=<id>` (sheet URL shape). */
const withShiftProperty = (config, shiftId) => {
  const properties = (config.properties || []).filter(
    (p) => !isShiftQueryParamName(p?.name) && !isCurrentShiftFilterName(p?.name),
  );
  properties.push({ name: 'shift', value: String(shiftId) });
  return { ...config, properties };
};

/** Never send `currentshift` as a TrustView query param — it only filters which Param rows to call. */
const withoutCurrentShiftFilter = (config) => ({
  ...config,
  properties: (config.properties || []).filter((p) => !isCurrentShiftFilterName(p?.name)),
});

/** Catalog download must not send a shift id (list is the whole exam). */
const withoutShiftQueryProperties = (config) => ({
  ...config,
  properties: (config.properties || []).filter((p) => !isShiftQueryParamName(p?.name)),
});

/** Ensure TrustView `type` is set (Param catalog defaults to currentshift). */
const withReportType = (config, typeValue) => {
  const want = String(typeValue || '').trim();
  if (!want) return config;
  const properties = (config.properties || []).filter(
    (p) => String(p?.name || '').trim().toLowerCase() !== 'type',
  );
  properties.push({ name: 'type', value: want });
  return { ...config, properties };
};

/**
 * Prepare a Param catalog download: strip shift filters; keep the user's `type`
 * only when it is a known catalog type.
 */
export const withParamShiftCatalog = (config) => {
  let next = withoutCurrentShiftFilter(withoutShiftQueryProperties(config));
  const existingType = propValueByNames(next.properties, ['type']);
  if (existingType && isParamShiftCatalogType(existingType)) {
    next = withReportType(next, existingType);
  }
  return next;
};

export const isParamShiftCatalogType = (type) =>
  PARAM_CATALOG_TYPES.has(String(type || '').trim().toLowerCase());

// ─── Concurrency helper ───────────────────────────────────────────────────────
const mapPool = async (items, limit, fn) => {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      out[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return out;
};

// ─── Multi-shift fetch (main exported entry-point) ────────────────────────────
/**
 * Same fetch shape as the Centre Stats sheet script:
 *   GET …/exceldownload?shift=<id>&type=centre&format=csv  + header token
 *
 * `currentshift` (Variables) is a filter only — never a query param:
 *   - blank or "bank" → every Param ES row (centre / pending_sync_status / csr / operator_details)
 *     or every matching Param shift for other types
 *   - a shift id → only Param rows whose shift_code matches
 * Param's currentshift is the default; a report tab overrides when it owns the variable.
 * An explicit filled `shift` variable is a single download.
 *
 * @param {{ examId?: string, paramRowKey?: string, paramCatalog?: boolean }} [opts]
 *   `paramRowKey` — limit to Param Shift type (e.g. "ES", "TS"). Training uses "TS".
 *   `paramCatalog` — Param tab: one TrustView call for the full shift list (no shift loop).
 */
export const callApi = async (config, { examId = '', paramRowKey = '', paramCatalog = false } = {}) => {
  const authed = await applyAuth(config);
  if (String(authed.method || 'GET').toUpperCase() === 'GET' && isTrustViewExcelDownload(authed.url)) {
    const reportTypeRaw = propValueByNames(authed.properties, ['type']).toLowerCase();
    // Param shift catalog: only when `type` is a known catalog download (not report types).
    if ((paramCatalog || isParamShiftCatalogType(reportTypeRaw)) && isParamShiftCatalogType(reportTypeRaw)) {
      return callApiOnce(withParamShiftCatalog(authed));
    }
    // Param tab with TrustView but no catalog type: do not invent type=currentshift (TrustView rejects it).
    if (paramCatalog) {
      throw new AppError(
        'TrustView does not accept type=currentshift for a shift list. Param shifts are loaded by CSV Import on the Param table (columns: Shift type, shift_code, Date, Shift indicate). To check your token works, set type=centre and shift to a Param shift id, then use Test request.',
        502,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    const reportType = reportTypeRaw;
    const usesEsRows = ES_REPORT_TYPES.has(reportType);
    const shiftTypeKey = String(paramRowKey || '').trim().toUpperCase() || (usesEsRows ? ES_PARAM_ROW_KEY : '');
    const currentShiftFilter = propValueByNames(authed.properties, ['currentshift', 'current_shift']);
    const explicitShift = propValueByNames(authed.properties, ['shift', 'shiftid', 'shift_id', 'shift_code']);
    const base = withoutCurrentShiftFilter(authed);
    const preview = applyProperties(base, { appendQuery: true });

    const paramShifts = await savedParamShifts(examId, { rowKey: shiftTypeKey });
    const metaByCode = new Map(paramShifts.map((s) => [s.code, s]));
    const shiftTypeLabel = shiftTypeKey || '';

    // Manual `shift=…` already on the URL or in variables → one call.
    if (explicitShift || urlHasFilledShiftQuery(preview.url)) {
      const one = explicitShift ? withShiftProperty(base, explicitShift) : base;
      const result = await callApiOnce(one);
      const code =
        explicitShift ||
        (() => {
          try {
            const params = new URL(preview.url).searchParams;
            for (const key of params.keys()) {
              if (isShiftQueryParamName(key)) {
                const v = String(params.get(key) || '').trim();
                if (v) return v;
              }
            }
          } catch {
            // ignore
          }
          return '';
        })();
      const meta = metaByCode.get(code) || { code, date: '', shift: '' };
      const json = Array.isArray(result.json) ? stampParamContext(result.json, meta) : result.json;
      return { ...result, json };
    }

    let shifts = paramShifts;
    // Data Download (Harry_DD): blank/bank = first ES shift only.
    // Stats Center / Sync Pending / CSR / Oprsummary: blank/bank = all ES; filled id = that shift.
    if (FIRST_ES_ONLY_REPORT_TYPES.has(reportType) && isCurrentShiftAll(currentShiftFilter)) {
      const esShifts = await savedParamShifts(examId, { rowKey: ES_PARAM_ROW_KEY });
      shifts = (esShifts.length ? esShifts : paramShifts).slice(0, 1);
    } else if (!isCurrentShiftAll(currentShiftFilter)) {
      shifts = paramShifts.filter((s) => s.code === currentShiftFilter);
      if (!shifts.length) {
        throw new AppError(
          `currentshift is "${currentShiftFilter}" but no${shiftTypeLabel ? ` ${shiftTypeLabel}` : ''} Param row has that shift id. Nothing to fetch.`,
          502,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }
    }
    if (!shifts.length) {
      throw new AppError(
        shiftTypeLabel
          ? `No ${shiftTypeLabel} rows with a Shift code in Param for this exam. Add Param rows (Shift type ${shiftTypeLabel}) first, or set currentshift / shift.`
          : 'There is no shift on the request and no Shift code in Param for this exam. Add Param rows first, or fill shift.',
        502,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }

    const settled = await mapPool(shifts, 4, async (meta) => {
      try {
        const part = await callApiOnce(withShiftProperty(base, meta.code));
        const rows = stampParamContext(Array.isArray(part.json) ? part.json : [], meta);
        return { code: meta.code, rows, empty: !rows.length };
      } catch (error) {
        // TrustView answers HTTP 200 "Invalid Request" for a shift id that has no report.
        if (/invalid request/i.test(String(error.message || ''))) {
          return { code: meta.code, rows: [], skipped: true };
        }
        throw error;
      }
    });
    const skippedShifts = settled.filter((part) => part.skipped).map((part) => part.code);
    const emptyShifts = settled.filter((part) => part.empty).map((part) => part.code);
    const json = settled.flatMap((part) => part.rows);
    if (!json.length) {
      const tried = shifts.map((s) => s.code).join(', ');
      if (skippedShifts.length) {
        throw new AppError(
          `The API answered: Invalid Request for shift ${skippedShifts.join(', ')}.`,
          502,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }
      throw new AppError(
        `No rows returned for shift ${tried || 'codes in Param'}${emptyShifts.length ? ' (empty CSV for each)' : ''}. Check token and type.`,
        502,
        ERROR_CODES.VALIDATION_ERROR,
      );
    }
    return { status: 200, json, skippedShifts };
  }
  return callApiOnce(authed);
};
