/**
 * Center-CSR list paging. The browser receives one page; lookup joins run on the server
 * for that page (or for the full set when search/filter needs display values).
 */
import { hasActiveQuery, rowMatchesQuery } from '../exam-tables/rowFilterMatch.js';
import { centerCsrMatchingRepository } from './center-csr-matching.repository.js';
import { decodeRow, getCustomFields } from './center-csr-matching-fields.service.js';
import { enrichRowsWithLookups } from './center-csr-lookup.service.js';
import { enrichRowsWithSummaries } from './center-csr-summary.service.js';
import {
  centerCodesFromRows,
  invalidateCenterCsrSourceCache,
  loadSourceRows,
} from './center-csr-source.service.js';

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 500;
const CACHE_TTL_MS = 2 * 60 * 1000;

/** @type {Map<string, { at: number, rows: object[] }>} */
const fullCache = new Map();

const normalizePage = (page) => Math.max(1, Number.parseInt(page, 10) || 1);
const normalizeLimit = (limit) =>
  Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(limit, 10) || DEFAULT_PAGE_SIZE));

export const invalidateCenterCsrListCache = (examId) => {
  const id = String(examId || '').trim();
  if (!id) {
    fullCache.clear();
    invalidateCenterCsrSourceCache();
    return;
  }
  fullCache.delete(id);
  invalidateCenterCsrSourceCache(id);
};

const loadStoredRows = async (examId) => {
  const [rows, fields] = await Promise.all([
    centerCsrMatchingRepository.findByExamId(examId),
    getCustomFields(),
  ]);
  return { fields, rows: rows.map((row) => decodeRow(row, fields)) };
};

const prefetchSummarySources = (rows, fields, examId, scoped) => {
  const views = [
    ...new Set(
      (Array.isArray(fields) ? fields : [])
        .filter((field) => field?.dataType === 'summary' && field?.summary?.sourceView)
        .map((field) => String(field.summary.sourceView).trim())
        .filter(Boolean),
    ),
  ];
  if (!views.length) return Promise.resolve();
  const codes = scoped ? centerCodesFromRows(rows) : [];
  const scope = codes.length && rows.every((row) => centerCodesFromRows([row]).length) ? codes : null;
  return Promise.all(
    views.map((view) => loadSourceRows(view, examId, scope ? { centerCodes: scope } : {})),
  );
};

const enrichDisplayRows = async (rows, fields, examId, { scoped = false } = {}) => {
  // Summary sources (Calling) load while lookup joins run, instead of after them.
  const summaryReady = prefetchSummarySources(rows, fields, examId, scoped);
  const withLookups = await enrichRowsWithLookups(rows, fields, examId, { scoped });
  await summaryReady;
  return enrichRowsWithSummaries(withLookups, fields, examId, { scoped });
};

const loadFullDisplayRows = async (examId) => {
  const hit = fullCache.get(examId);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.rows;
  const { fields, rows } = await loadStoredRows(examId);
  const enriched = await enrichDisplayRows(rows, fields, examId, { scoped: false });
  fullCache.set(examId, { at: Date.now(), rows: enriched });
  return enriched;
};

const visibleRows = (rows, visible) =>
  typeof visible === 'function' ? rows.filter((row) => visible(row)) : rows;

const queryOf = (options = {}) => ({
  search: typeof options.search === 'string' ? options.search : '',
  filters: options.filters && typeof options.filters === 'object' ? options.filters : undefined,
});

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

/**
 * @param {string} examId
 * @param {{ page?: number, limit?: number, search?: string, filters?: object, all?: boolean, stored?: boolean }} options
 * @param {{ visible?: (row: object) => boolean }} [access]
 */
export const listCenterCsrRows = async (examId, options = {}, access = {}) => {
  const id = String(examId || '').trim();
  if (!id) {
    return { rows: [], total: 0, page: 1, limit: DEFAULT_PAGE_SIZE, totalPages: 0 };
  }

  const query = queryOf(options);
  const wantsQuery = hasActiveQuery(query);

  // Import matching only needs stored keys — skip lookup joins and source tables.
  if (options.stored) {
    const { rows } = await loadStoredRows(id);
    const visible = visibleRows(rows, access.visible);
    const matched = wantsQuery ? visible.filter((row) => rowMatchesQuery(row, query)) : visible;
    return { rows: matched, total: matched.length, page: 1, limit: matched.length || DEFAULT_PAGE_SIZE, totalPages: 1 };
  }

  // Search / filter / export must see lookup + summary values across the exam.
  if (options.all || wantsQuery) {
    const full = visibleRows(await loadFullDisplayRows(id), access.visible);
    const matched = wantsQuery ? full.filter((row) => rowMatchesQuery(row, query)) : full;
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
  }

  const page = normalizePage(options.page);
  const limit = normalizeLimit(options.limit);
  // Row scopes & assignee visibility can depend on hydrated lookup columns (e.g. ZM/RM/AM/VC), so filter after enrichment.
  if (typeof access.visible === 'function' && access.seesAllRows !== true) {
    const full = await loadFullDisplayRows(id);
    const visible = visibleRows(full, access.visible);
    return pageSlice(visible, page, limit);
  }

  const [fields, total] = await Promise.all([
    getCustomFields(),
    centerCsrMatchingRepository.countByExamId(id),
  ]);
  const totalPages = Math.max(1, Math.ceil(total / limit) || 1);
  const safePage = Math.min(page, totalPages);
  const stored = (await centerCsrMatchingRepository.findPageByExamId(id, safePage, limit)).map((row) =>
    decodeRow(row, fields),
  );
  const enriched = await enrichDisplayRows(stored, fields, id, { scoped: true });
  return {
    rows: enriched,
    total,
    page: safePage,
    limit,
    totalPages,
  };
};

const facetText = (raw) => {
  if (raw == null || raw === '') return '';
  if (Array.isArray(raw)) return raw.map((v) => String(v ?? '')).filter(Boolean).join(', ');
  return String(raw);
};

/**
 * Set-filter counts from the full display set (lookup columns included).
 * @param {string} examId
 * @param {{ keys?: string[], search?: string, filters?: object }} options
 * @param {{ visible?: (row: object) => boolean }} [access]
 */
export const listCenterCsrFacets = async (examId, options = {}, access = {}) => {
  const id = String(examId || '').trim();
  const keys = [...new Set((options.keys || []).map(String).filter(Boolean))].slice(0, 24);
  if (!id || !keys.length) return { facets: {} };

  const query = queryOf(options);
  // When row-level / assignee visibility applies, hydrate lookup columns first so counts match visible rows.
  const rows =
    typeof access.visible === 'function' && access.seesAllRows !== true
      ? await loadFullDisplayRows(id)
      : (await loadStoredRows(id)).rows;
  const visible = visibleRows(rows, access.visible);
  const matched = hasActiveQuery(query) ? visible.filter((row) => rowMatchesQuery(row, query)) : visible;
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
