/**
 * Device Master list paging for Param and report tabs.
 * The browser receives one page. Raw tabs search and filter in Mongo.
 * Export, row scopes, and aggregated summary tabs read the display set
 * from Redis and then slice.
 */
import { hasActiveQuery, rowMatchesQuery } from '../exam-tables/rowFilterMatch.js';
import { deviceRepository } from './device.repository.js';
import { decodeDevice, getCustomFields } from './device-fields.service.js';
import {
  countDeviceTabRows,
  findDeviceTabPage,
  isAggregatedDeviceTab,
  listDeviceTabRows,
  sampleDeviceTabKeys,
} from './device-tab-import.service.js';
import { cachedDeviceListRows } from './device-list-cache.js';

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 500;
const SYSTEM_KEYS = new Set(['id', 'version', 'created_at', 'updated_at', 'exam_id', '_id']);

const normalizePage = (page) => Math.max(1, Number.parseInt(page, 10) || 1);
const normalizeLimit = (limit) =>
  Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(limit, 10) || DEFAULT_PAGE_SIZE));

const queryOf = (options = {}) => ({
  search: typeof options.search === 'string' ? options.search : '',
  filters: options.filters && typeof options.filters === 'object' ? options.filters : undefined,
});

const matchValues = (row) => {
  const out = {};
  Object.entries(row || {}).forEach(([key, value]) => {
    if (!SYSTEM_KEYS.has(key)) out[key] = value;
  });
  return out;
};

const visibleRows = (rows, visible) =>
  typeof visible === 'function' ? rows.filter((row) => visible(row)) : rows;

const matchedRows = (rows, query) =>
  hasActiveQuery(query) ? rows.filter((row) => rowMatchesQuery(matchValues(row), query)) : rows;

const pageSlice = (rows, page, limit) => {
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit) || 1);
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  return {
    rows: rows.slice(start, start + limit),
    total,
    page: safePage,
    limit,
    totalPages,
  };
};

const emptyPage = (limit = DEFAULT_PAGE_SIZE) => ({
  rows: [],
  total: 0,
  page: 1,
  limit,
  totalPages: 0,
});

const SAFE_FIELD = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const FILTER_BLANK = '__dt_blank__';

const escapeRegex = (raw) => String(raw ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Match a flat Device Master field stored either top-level or under `values`. */
const fieldClause = (key, clause) => ({
  $or: [{ [key]: clause }, { [`values.${key}`]: clause }],
});

const filterClause = (key, filter) => {
  if (!filter || typeof filter !== 'object') return null;
  const op = filter.op;
  if (op === 'contains') return fieldClause(key, { $regex: escapeRegex(filter.value ?? ''), $options: 'i' });
  if (op === 'startsWith') return fieldClause(key, { $regex: `^${escapeRegex(filter.value ?? '')}`, $options: 'i' });
  if (op === 'equals') {
    if (typeof filter.value === 'boolean' || typeof filter.value === 'number' || filter.value === null) {
      return fieldClause(key, filter.value);
    }
    return fieldClause(key, { $regex: `^${escapeRegex(filter.value ?? '')}$`, $options: 'i' });
  }
  if (op === 'in') {
    const wanted = (Array.isArray(filter.value) ? filter.value : []).map((s) => String(s));
    if (!wanted.length) return null;
    const includesBlank = wanted.some((s) => s === FILTER_BLANK);
    const nonBlank = wanted.filter((s) => s && s !== FILTER_BLANK);
    const clauses = [];
    if (includesBlank) {
      clauses.push(
        fieldClause(key, { $exists: false }),
        fieldClause(key, null),
        fieldClause(key, ''),
        fieldClause(key, []),
      );
    }
    nonBlank.forEach((value) => {
      clauses.push(fieldClause(key, { $regex: `^${escapeRegex(value)}$`, $options: 'i' }));
    });
    return clauses.length ? { $or: clauses } : null;
  }
  // Numeric ranges compare as numbers in the table. Device counts are often stored
  // as strings, so those filters use the in-memory matcher.
  if (op === 'between' || op === 'gte' || op === 'lte') return undefined;
  return null;
};

const rawTabMongoMatch = (keys, query) => {
  const and = [];
  const filters = query.filters && typeof query.filters === 'object' ? query.filters : {};
  Object.entries(filters).forEach(([key, filter]) => {
    if (!SAFE_FIELD.test(key) || filter == null || filter === '') return;
    const clause = filterClause(key, filter);
    if (clause === undefined) return null;
    if (clause) and.push(clause);
  });
  const search = String(query.search || '').trim();
  if (search) {
    const safeKeys = keys.filter((key) => SAFE_FIELD.test(key));
    if (!safeKeys.length) return null;
    const rx = escapeRegex(search);
    and.push({
      $or: safeKeys.flatMap((key) => [
        { [key]: { $regex: rx, $options: 'i' } },
        { [`values.${key}`]: { $regex: rx, $options: 'i' } },
      ]),
    });
  }
  if (!and.length) return {};
  return and.length === 1 ? and[0] : { $and: and };
};

const loadParamRows = async (examId) =>
  cachedDeviceListRows('param', examId, async () => {
    const [rows, fields] = await Promise.all([
      deviceRepository.findByExamId(examId),
      getCustomFields(),
    ]);
    return rows.map((row) => decodeDevice(row, fields));
  });

const loadTabRows = async (view, examId) =>
  cachedDeviceListRows(`tab:${view}`, examId, () => listDeviceTabRows(view, examId));

const listFromFull = (rows, options, access) => {
  const query = queryOf(options);
  const visible = visibleRows(rows, access.visible);
  const matched = matchedRows(visible, query);
  if (options.all) {
    return {
      rows: matched,
      total: matched.length,
      page: 1,
      limit: matched.length || DEFAULT_PAGE_SIZE,
      totalPages: 1,
    };
  }
  return pageSlice(matched, normalizePage(options.page), normalizeLimit(options.limit));
};

/**
 * @param {string} examId
 * @param {{ page?: number, limit?: number, search?: string, filters?: object, all?: boolean }} options
 * @param {{ visible?: (row: object) => boolean, seesAllRows?: boolean }} [access]
 */
export const listParamRows = async (examId, options = {}, access = {}) => {
  const id = String(examId || '').trim();
  const limit = normalizeLimit(options.limit);
  if (!id) return emptyPage(limit);

  const query = queryOf(options);
  const wantsQuery = hasActiveQuery(query);
  const rowScoped = typeof access.visible === 'function' && access.seesAllRows !== true;

  if (options.all || wantsQuery || rowScoped) {
    return listFromFull(await loadParamRows(id), options, access);
  }

  const page = normalizePage(options.page);
  const [fields, total] = await Promise.all([
    getCustomFields(),
    deviceRepository.countByExamId(id),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / limit) || 1);
  const safePage = Math.min(page, totalPages);
  const stored = (await deviceRepository.findPageByExamId(id, safePage, limit)).map((row) =>
    decodeDevice(row, fields),
  );
  return { rows: stored, total, page: safePage, limit, totalPages };
};

/**
 * @param {string} view
 * @param {string} examId
 * @param {{ page?: number, limit?: number, search?: string, filters?: object, all?: boolean }} options
 * @param {{ visible?: (row: object) => boolean, seesAllRows?: boolean }} [access]
 */
export const listDeviceTabPage = async (view, examId, options = {}, access = {}) => {
  const key = String(view || '').trim();
  const id = String(examId || '').trim();
  const limit = normalizeLimit(options.limit);
  if (!key || !id) return emptyPage(limit);

  const query = queryOf(options);
  const wantsQuery = hasActiveQuery(query);
  const rowScoped = typeof access.visible === 'function' && access.seesAllRows !== true;
  const aggregated = isAggregatedDeviceTab(key);

  // Export still needs the display set. Search and filters on raw tabs stay in Mongo.
  if (options.all || rowScoped || aggregated) {
    return listFromFull(await loadTabRows(key, id), options, access);
  }

  let extraMatch;
  if (wantsQuery) {
    const keys = await sampleDeviceTabKeys(key, id);
    extraMatch = rawTabMongoMatch(keys, query);
    if (extraMatch == null) {
      return listFromFull(await loadTabRows(key, id), options, access);
    }
  }

  const page = normalizePage(options.page);
  const total = await countDeviceTabRows(key, id, extraMatch);
  const totalPages = Math.max(1, Math.ceil((Number(total) || 0) / limit) || 1);
  const safePage = Math.min(page, totalPages);
  const rows = await findDeviceTabPage(key, id, safePage, limit, extraMatch);
  return { rows, total: Number(total) || 0, page: safePage, limit, totalPages };
};

const facetText = (raw) => {
  if (raw == null || raw === '') return '';
  if (Array.isArray(raw)) return raw.map((v) => String(v ?? '')).filter(Boolean).join(', ');
  return String(raw);
};

const facetsFromRows = (rows, keys, query, access) => {
  const visible = visibleRows(rows, access.visible);
  const matched = matchedRows(visible, query);
  const facets = {};
  keys.forEach((key) => {
    const counts = {};
    matched.forEach((row) => {
      const text = facetText(row?.[key]);
      const bucket = text || '__dt_blank__';
      counts[bucket] = (counts[bucket] || 0) + 1;
    });
    facets[key] = counts;
  });
  return { facets };
};

const facetKeys = (keys) => [...new Set((keys || []).map(String).filter(Boolean))].slice(0, 40);

export const listParamFacets = async (examId, options = {}, access = {}) => {
  const id = String(examId || '').trim();
  const keys = facetKeys(options.keys);
  if (!id || !keys.length) return { facets: {} };
  return facetsFromRows(await loadParamRows(id), keys, queryOf(options), access);
};

export const listDeviceTabFacets = async (view, examId, options = {}, access = {}) => {
  const key = String(view || '').trim();
  const id = String(examId || '').trim();
  const keys = facetKeys(options.keys);
  if (!key || !id || !keys.length) return { facets: {} };
  return facetsFromRows(await loadTabRows(key, id), keys, queryOf(options), access);
};
