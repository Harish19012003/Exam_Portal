import { DEFAULT_EXAM_VIEW } from '@exam-view/shared';
import { apiClient } from '../../api/client';

const unwrap = (response) => response?.data?.data ?? response?.data;
const base = (examId) => `/exams/${encodeURIComponent(examId)}/table`;
const withView = (view) => ({ view: view || DEFAULT_EXAM_VIEW });

/** { exists, table, view, fields, features, views } */
export const getExamTable = async (examId, view = DEFAULT_EXAM_VIEW) =>
  unwrap(await apiClient.get(base(examId), { params: withView(view) }));

/** Create the exam's shared table shell (or ensure a tab's field config), optionally from a preset. */
export const createExamTable = async (examId, { presetId, view = DEFAULT_EXAM_VIEW } = {}) =>
  unwrap(
    await apiClient.post(base(examId), {
      ...(presetId != null ? { presetId } : {}),
      ...withView(view),
    }),
  );

/**
 * Save the Fields drawer and/or Feature Builder for one exam tab.
 * The server persists field definitions to match `fields` for that view.
 * Removing fields needs `confirmDrops: true` when data would be deleted.
 */
export const saveExamTableConfig = async (
  examId,
  { fields, features, confirmDrops, view = DEFAULT_EXAM_VIEW } = {},
) =>
  unwrap(
    await apiClient.put(`${base(examId)}/config`, {
      fields,
      features,
      confirmDrops,
      ...withView(view),
    }),
  );

/** Stable query-key / cache signature for header filters. */
export const examRowsFiltersSig = (filters) => {
  if (!filters || typeof filters !== 'object') return '';
  const keys = Object.keys(filters).filter((k) => filters[k] != null && filters[k] !== '').sort();
  if (!keys.length) return '';
  const slim = {};
  keys.forEach((k) => {
    slim[k] = filters[k];
  });
  return JSON.stringify(slim);
};

/**
 * Paginated exam rows. Exam Day UI loads Center list (`center-list`) then expands live.
 * Pass `slimForView: 'exam-day'` to return only Exam Day keys (+ `ds_*` / `__exam_day`).
 */
export const listExamRows = async (
  examId,
  {
    page = 1,
    limit = 100,
    search = '',
    searchKeys,
    filters,
    all = false,
    view = DEFAULT_EXAM_VIEW,
    slimForView = '',
    focusDateId = '',
  } = {},
) =>
  unwrap(
    await apiClient.get(`${base(examId)}/rows`, {
      params: {
        view: view || DEFAULT_EXAM_VIEW,
        ...(all
          ? { all: 1 }
          : {
              page,
              limit,
            }),
        ...(String(search || '').trim() ? { search: String(search).trim() } : {}),
        ...(Array.isArray(searchKeys) && searchKeys.length
          ? { searchKeys: searchKeys.join(',') }
          : {}),
        ...(examRowsFiltersSig(filters) ? { filters: JSON.stringify(filters) } : {}),
        ...(String(slimForView || '').trim()
          ? { slimForView: String(slimForView).trim() }
          : {}),
        ...(String(focusDateId || '').trim()
          ? { focusDateId: String(focusDateId).trim() }
          : {}),
      },
    }),
  );
export const createExamRow = async (examId, values, view = DEFAULT_EXAM_VIEW) =>
  unwrap(await apiClient.post(`${base(examId)}/rows`, { values, ...withView(view) }));
export const createExamRowsBulk = async (examId, rows, view = DEFAULT_EXAM_VIEW) =>
  unwrap(await apiClient.post(`${base(examId)}/rows/bulk`, { rows, ...withView(view) }));

/** Slim id + match-key values for CSV Update / Upsert (no full row download). */
export const listExamRowMatchIndex = async (examId, matchKey, view = DEFAULT_EXAM_VIEW) =>
  unwrap(
    await apiClient.get(`${base(examId)}/rows/match-index`, {
      params: { key: String(matchKey || '').trim(), ...withView(view) },
    }),
  );

/** DB facet counts for set-filter columns: `{ facets: { [fieldKey]: { [value]: count } } }`. */
export const listExamRowFacets = async (
  examId,
  { keys = [], search = '', searchKeys, filters, view = DEFAULT_EXAM_VIEW } = {},
) =>
  unwrap(
    await apiClient.get(`${base(examId)}/rows/facets`, {
      params: {
        ...withView(view),
        keys: (Array.isArray(keys) ? keys : []).map(String).filter(Boolean).join(','),
        ...(String(search || '').trim() ? { search: String(search).trim() } : {}),
        ...(Array.isArray(searchKeys) && searchKeys.length
          ? { searchKeys: searchKeys.join(',') }
          : {}),
        ...(examRowsFiltersSig(filters) ? { filters: JSON.stringify(filters) } : {}),
      },
    }),
  );
export const updateExamRow = async (examId, rowId, values, view = DEFAULT_EXAM_VIEW) =>
  unwrap(
    await apiClient.patch(`${base(examId)}/rows/${encodeURIComponent(rowId)}`, {
      values,
      ...withView(view),
    }),
  );

/** Batch update multiple rows with individual value patches in one HTTP call. */
export const updateExamRowsBulkIndividual = async (
  examId,
  patches,
  view = DEFAULT_EXAM_VIEW,
) =>
  unwrap(
    await apiClient.post(`${base(examId)}/rows/bulk-patch`, {
      patches,
      ...withView(view),
    }),
  );

/**
 * Mass Edit against the database.
 * - `{ all: true, values }` → every row in the exam table
 * - `{ ids, values }` → only those row ids
 * - `{ filters, search, searchKeys, values }` → server matches then updates
 */
export const bulkUpdateExamRows = async (
  examId,
  {
    values,
    ids,
    all = false,
    filters,
    search,
    searchKeys,
    view = DEFAULT_EXAM_VIEW,
  } = {},
) =>
  unwrap(
    await apiClient.post(`${base(examId)}/rows/bulk-update`, {
      values,
      ids,
      all: Boolean(all),
      ...(filters && typeof filters === 'object' ? { filters } : {}),
      ...(typeof search === 'string' ? { search } : {}),
      ...(Array.isArray(searchKeys) ? { searchKeys } : {}),
      ...withView(view),
    }),
  );

/**
 * Delete rows.
 * - `deleteExamRows(examId, ids)` → those ids
 * - `deleteExamRows(examId, { all: true, view })` → entire table for that view (one DB wipe)
 * - `deleteExamRows(examId, { ids, view })` → those ids
 */
export const deleteExamRows = async (examId, idsOrOpts) => {
  if (idsOrOpts && !Array.isArray(idsOrOpts) && typeof idsOrOpts === 'object') {
    const { ids, all = false, view } = idsOrOpts;
    return unwrap(
      await apiClient.post(`${base(examId)}/rows/delete`, {
        ...(Array.isArray(ids) ? { ids } : {}),
        all: Boolean(all),
        ...withView(view),
      }),
    );
  }
  return unwrap(await apiClient.post(`${base(examId)}/rows/delete`, { ids: idsOrOpts }));
};

/** Expand / soft-hide Op/Guard Calling rows (chunked — pass centerOffset/centerLimit for progress). */
export const syncCallingRows = async (
  examId,
  { centerOffset = 0, centerLimit = 200 } = {},
) =>
  unwrap(
    await apiClient.post(`${base(examId)}/rows/sync-calling`, {
      centerOffset,
      centerLimit,
    }),
  );

/** Server / thrown validation message if present, else a generic fallback. */
export const apiErrorMessage = (error, fallback) => {
  const data = error?.response?.data;
  const fromApi =
    (typeof data?.message === 'string' && data.message.trim()) ||
    (typeof data?.error?.message === 'string' && data.error.message.trim()) ||
    (typeof data?.error === 'string' && data.error.trim()) ||
    '';
  if (fromApi) return fromApi;
  const local = typeof error?.message === 'string' ? error.message.trim() : '';
  // Axios default ("Request failed with status code 400") is not useful — keep fallback.
  if (
    local &&
    local !== 'Network Error' &&
    !/^Request failed with status code \d+$/i.test(local)
  ) {
    return local;
  }
  return fallback || 'Something went wrong';
};
