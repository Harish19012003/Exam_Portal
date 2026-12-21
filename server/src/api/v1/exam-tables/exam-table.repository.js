import {
  CALLING_HIDDEN_KEY,
  CALLING_SYSTEM_KEYS,
  DEFAULT_EXAM_VIEW,
  EXAM_DAY_META_KEY,
  EXAM_DAY_VIEW,
} from '@exam-view/shared';
import { ObjectId } from '@mikro-orm/mongodb';
import { getDb, getEm } from '../../../database/connection.js';
import { Exam, ExamTable, ExamRow, User } from '../../../database/entities/index.js';
import { encodeCellValue, decodeCellValue } from '../exams/exam.repository.js';
import {
  buildValuesMongoMatch,
  combineMongoMatch,
  hasActiveQuery,
  rowMatchesQuery,
  safeSearchKeysFromFields,
} from './rowFilterMatch.js';

const SAFE_VALUE_KEY = /^[a-z][a-z0-9_]{0,39}$/;
/** Must match client FILTER_BLANK_VALUE / rowFilterMatch. */
const FILTER_BLANK_VALUE = '__dt_blank__';
const MAX_FACET_KEYS = 24;
const OBJECT_ID_HEX = /^[a-f0-9]{24}$/i;

/**
 * Native Mongo filter for exam_rows / exam_calling_rows.
 * Docs are stored with `_id` only (MikroORM serializedPrimaryKey); API ids are that hex string.
 * Filtering `{ id: "…" }` alone matches nothing and Bulk Import looked like a silent success.
 */
export const nativeRowIdFilter = (examId, rowId) => {
  const sid = String(rowId || '').trim();
  if (!sid) return null;
  const base = { exam_id: String(examId) };
  if (OBJECT_ID_HEX.test(sid)) {
    return { ...base, $or: [{ id: sid }, { _id: new ObjectId(sid) }] };
  }
  return { ...base, id: sid };
};

export const SYSTEM_COLUMNS = ['id', 'sys_created_by', 'sys_updated_by', 'sys_created_at', 'sys_updated_at'];

/**
 * Excluded from the shared Center spreadsheet:
 * - legacy `exam-day` snapshots
 * Calling lives in `exam_calling_rows` (never `exam_rows.row_view`).
 */
const NON_SHARED_ROW_VIEWS = [EXAM_DAY_VIEW];

/**
 * Mongo filter for shared Center-list rows (and Unique-import / Exam Day live source).
 */
export const rowViewMatch = (view = DEFAULT_EXAM_VIEW) => {
  void view;
  return { row_view: { $nin: NON_SHARED_ROW_VIEWS } };
};

/** Calling no longer persists into exam_rows. */
export const persistRowView = (_view = DEFAULT_EXAM_VIEW) => null;

/** Rows without a `sort_order` (legacy) sort after every numbered row. */
const CENTER_ORDER_LAST = Number.MAX_SAFE_INTEGER;

/** Next free Center-list position for an exam (after the highest numbered row). */
const nextSortOrder = async (em, examId) => {
  const top = await em.findOne(
    ExamRow,
    { exam_id: examId, sort_order: { $ne: null } },
    { orderBy: { sort_order: 'DESC' } },
  );
  return Number.isFinite(top?.sort_order) ? top.sort_order + 1 : 0;
};

/** Center-list order: numbered rows ascending, then legacy rows newest first. */
const compareCenterRows = (a, b) => {
  const ao = Number.isFinite(a?.sort_order) ? a.sort_order : CENTER_ORDER_LAST;
  const bo = Number.isFinite(b?.sort_order) ? b.sort_order : CENTER_ORDER_LAST;
  if (ao !== bo) return ao < bo ? -1 : 1;
  const at = new Date(a?.sys_created_at).getTime() || 0;
  const bt = new Date(b?.sys_created_at).getTime() || 0;
  return bt - at;
};

export const isSafeColumnName = (name) => /^[a-z][a-z0-9_]{0,39}$/.test(String(name || ''));
export const isReservedKey = (key) => key === 'id' || String(key).startsWith('sys_');

/** Merge legacy root fields into view_configs so older exams keep working. */
export const readViewConfigs = (table) => {
  const configs =
    table?.view_configs && typeof table.view_configs === 'object' && !Array.isArray(table.view_configs)
      ? { ...table.view_configs }
      : {};
  if (!configs[DEFAULT_EXAM_VIEW]) {
    configs[DEFAULT_EXAM_VIEW] = {
      fields: Array.isArray(table?.fields) ? table.fields : [],
      features: table?.features ?? null,
    };
  }
  return configs;
};

const normalizeFieldList = (fields) =>
  (Array.isArray(fields) ? fields : []).map((def, i) => ({
    ...def,
    key: def.key,
    label: def.label,
    dataType: def.dataType || 'text',
    order: def.order ?? i + 1,
  }));

export const effectiveType = (def) => {
  // User-tag assignees follow the field type only (ignore stale allowMultiple).
  if (def?.optionsSource === 'userTags') {
    return def.dataType === 'multiselect' || def.dataType === 'tags' ? 'multiselect' : 'text';
  }
  // Smart pick stores a source-row id like a single-select dropdown.
  if (def?.dataType === 'smartPick') return 'dropdown';
  if (def?.dataType === 'aadhaar') return 'text';
  return (def?.dataType === 'dropdown' || def?.dataType === 'status') && def?.allowMultiple
    ? 'multiselect'
    : def?.dataType || 'text';
};

/** @deprecated no SQL column types */
export const columnSqlType = () => 'json';

/** @deprecated physical tables removed — kept for any leftover imports */
export const physicalTableName = (tableId) => `exam_rows:${tableId}`;

export const ensureMetaTables = async () => {};

export const examExists = async (examId) => {
  const em = getEm();
  const exam = await em.findOne(Exam, { _id: String(examId) });
  return Boolean(exam);
};

export const findTableByExamId = async (examId) => {
  const em = getEm();
  const row = await em.findOne(ExamTable, { exam_id: String(examId) });
  if (!row) return null;
  return {
    id: String(row.id ?? row._id),
    examId: row.exam_id,
    tableName: null,
    features: row.features ?? null,
    viewConfigs: readViewConfigs(row),
    createdAt: row.created_at,
  };
};

export const createTable = async (examId, userId) => {
  const em = getEm();
  const entity = em.create(ExamTable, {
    exam_id: String(examId),
    fields: [],
    features: null,
    view_configs: {
      [DEFAULT_EXAM_VIEW]: { fields: [], features: null },
    },
    created_by: userId || null,
  });
  await em.persist(entity).flush();
  return String(entity.id ?? entity._id);
};

export const dropTable = async (tableId) => {
  const em = getEm();
  const tid = String(tableId);
  // Single lookup: serialized id or raw ObjectId string.
  const table =
    (await em.findOne(ExamTable, { id: tid })) ||
    (await em.findOne(ExamTable, { _id: tableId }));
  if (!table) return;
  await em.nativeDelete(ExamRow, { exam_id: table.exam_id });
  await em.remove(table).flush();
};

export const dropTableForExam = async (examId) => {
  const em = getEm();
  const table = await em.findOne(ExamTable, { exam_id: String(examId) });
  if (table) {
    await em.nativeDelete(ExamRow, { exam_id: String(examId) });
    await em.remove(table).flush();
  } else {
    await em.nativeDelete(ExamRow, { exam_id: String(examId) });
  }
};

/** Field defs for one view from an already-loaded table snapshot (no DB). */
export const fieldsForViewFromTableSnapshot = (table, view = DEFAULT_EXAM_VIEW) =>
  normalizeFieldList(table?.viewConfigs?.[view]?.fields);

/** Union of field defs across every tab from a table snapshot (no DB). */
export const allFieldsFromTableSnapshot = (table) => {
  const configs = table?.viewConfigs || {};
  const byKey = new Map();
  Object.values(configs).forEach((cfg) => {
    normalizeFieldList(cfg?.fields).forEach((f) => {
      if (!byKey.has(f.key)) byKey.set(f.key, f);
    });
  });
  return [...byKey.values()];
};

export const listFields = async (tableId, view = DEFAULT_EXAM_VIEW) => {
  const em = getEm();
  const table = await em.findOne(ExamTable, { id: String(tableId) });
  if (!table) return [];
  return fieldsForViewFromTableSnapshot({ viewConfigs: readViewConfigs(table) }, view);
};

/** Union of field defs across every tab (first occurrence wins for type decode). */
export const listAllFields = async (tableId) => {
  const em = getEm();
  const table = await em.findOne(ExamTable, { id: String(tableId) });
  if (!table) return [];
  return allFieldsFromTableSnapshot({ viewConfigs: readViewConfigs(table) });
};

/** Field keys used by any tab other than `view`. */
export const keysUsedOutsideView = async (tableId, view) => {
  const em = getEm();
  const table = await em.findOne(ExamTable, { id: String(tableId) });
  if (!table) return new Set();
  const configs = readViewConfigs(table);
  const keys = new Set();
  Object.entries(configs).forEach(([key, cfg]) => {
    if (key === view) return;
    normalizeFieldList(cfg?.fields).forEach((f) => keys.add(f.key));
  });
  return keys;
};

export const applyFields = async (tableId, fields, view = DEFAULT_EXAM_VIEW) => {
  const em = getEm();
  const table = await em.findOne(ExamTable, { id: String(tableId) });
  if (!table) throw new Error('Exam table not found');
  const normalized = (fields || []).map((def, i) => ({
    ...def,
    key: def.key,
    label: def.label,
    dataType: def.dataType,
    order: i + 1,
  }));
  const configs = readViewConfigs(table);
  const prev = configs[view] || { fields: [], features: null };
  configs[view] = { ...prev, fields: normalized };
  const patch = { view_configs: configs, updated_at: new Date() };
  // Keep legacy root columns in sync for center-list.
  if (view === DEFAULT_EXAM_VIEW) patch.fields = normalized;
  em.assign(table, patch);
  await em.flush();
};

export const saveFeatures = async (tableId, features, view = DEFAULT_EXAM_VIEW) => {
  const em = getEm();
  const table = await em.findOne(ExamTable, { id: String(tableId) });
  if (!table) return;
  const configs = readViewConfigs(table);
  const prev = configs[view] || { fields: [], features: null };
  configs[view] = { ...prev, features };
  const patch = { view_configs: configs, updated_at: new Date() };
  if (view === DEFAULT_EXAM_VIEW) patch.features = features;
  em.assign(table, patch);
  await em.flush();
};

/** Drop stored cell values for keys that are no longer used by any tab. */
export const stripUnusedKeysFromRows = async (examId, keys) => {
  const drop = (keys || []).map(String).filter(Boolean);
  if (!drop.length) return 0;
  const em = getEm();
  const unset = {};
  drop.forEach((key) => {
    unset[`values.${key}`] = '';
  });
  // Only rows that actually store one of the dropped keys (same as the old in-memory path).
  const hasKey = drop.map((key) => ({ [`values.${key}`]: { $exists: true } }));
  return em.nativeUpdate(
    ExamRow,
    { exam_id: String(examId), $or: hasKey },
    { $unset: unset, $set: { sys_updated_at: new Date() } },
  );
};

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;

const userLabel = (first, last, email) =>
  [first, last].filter(Boolean).join(' ').trim() || email || '';

const USER_LABEL_FIELDS = ['_id', 'first_name', 'last_name', 'email'];

const loadUsers = async (em, ids) => {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await em.find(User, { _id: { $in: unique } }, { fields: USER_LABEL_FIELDS });
  return new Map(users.map((u) => [String(u._id), u]));
};

const EMPTY_USER_MAP = new Map();

const buildFieldIndex = (fields) => {
  const list = Array.isArray(fields) ? fields : [];
  const fieldByKey = new Map(list.map((f) => [f.key, f]));
  return { fieldByKey, fieldKeys: list.map((f) => f.key) };
};

/**
 * @param {Set<string>|null} keepKeys When set, only those keys (+ optional extras) are returned.
 * @param {{ includeDateShiftKeys?: boolean, includeExamDayMeta?: boolean }} [slimExtras]
 */
const decodeRowValuesWithIndex = (raw, fieldIndex, keepKeys = null, slimExtras = null) => {
  const values = {};
  const stored = raw.values || {};
  const keep = keepKeys instanceof Set && keepKeys.size ? keepKeys : null;
  const extras = slimExtras && typeof slimExtras === 'object' ? slimExtras : {};
  const keys = keep
    ? new Set([
        ...keep,
        ...Object.keys(stored).filter((k) => {
          const key = String(k);
          if (extras.includeDateShiftKeys && key.startsWith('ds_')) return true;
          if (extras.includeExamDayMeta && key === EXAM_DAY_META_KEY) return true;
          return false;
        }),
      ])
    : // Decode every known field; also keep any extra stored keys so other tabs' data stays available.
      new Set([...fieldIndex.fieldKeys, ...Object.keys(stored)]);
  keys.forEach((key) => {
    if (!Object.prototype.hasOwnProperty.call(stored, key) && !fieldIndex.fieldByKey.has(key)) {
      return;
    }
    const field = fieldIndex.fieldByKey.get(key);
    if (field) values[key] = decodeCellValue(stored[key], effectiveType(field));
    else if (Object.prototype.hasOwnProperty.call(stored, key)) values[key] = stored[key];
  });
  return values;
};

const decodeRowValues = (raw, fields, keepKeys = null, slimExtras = null) =>
  decodeRowValuesWithIndex(raw, buildFieldIndex(fields), keepKeys, slimExtras);

const mapRow = (raw, fields, userMap, fieldIndex = null, keepKeys = null, slimExtras = null) => {
  const created = userMap.get(String(raw.sys_created_by || ''));
  const updated = userMap.get(String(raw.sys_updated_by || ''));
  const createdLabel = created
    ? userLabel(created.first_name, created.last_name, created.email)
    : '';
  const index = fieldIndex || buildFieldIndex(fields);
  return {
    id: String(raw.id ?? raw._id),
    values: decodeRowValuesWithIndex(raw, index, keepKeys, slimExtras),
    createdAt: raw.sys_created_at,
    updatedAt: raw.sys_updated_at,
    createdByLabel: createdLabel,
    updatedByLabel: updated
      ? userLabel(updated.first_name, updated.last_name, updated.email) || createdLabel
      : createdLabel,
  };
};

const mapRows = (rawList, fields, userMap = EMPTY_USER_MAP, keepKeys = null, slimExtras = null) => {
  const fieldIndex = buildFieldIndex(fields);
  return (rawList || []).map((r) => mapRow(r, fields, userMap, fieldIndex, keepKeys, slimExtras));
};

/** One Mongo round-trip: total count + page slice. */
const countAndPageRows = async (em, match, page, limit) => {
  const offset = (page - 1) * limit;
  const [facet] = await em.aggregate(ExamRow, [
    { $match: match },
    {
      $facet: {
        meta: [{ $count: 'total' }],
        rows: [
          { $addFields: { _center_order: { $ifNull: ['$sort_order', CENTER_ORDER_LAST] } } },
          { $sort: { _center_order: 1, sys_created_at: -1 } },
          { $skip: offset },
          { $limit: limit },
        ],
      },
    },
  ]);
  return {
    total: Number(facet?.meta?.[0]?.total) || 0,
    raw: Array.isArray(facet?.rows) ? facet.rows : [],
  };
};

/**
 * Shared Center-list rows for cross-table joins.
 * Skips user labels and Unique-import rollup so each center keeps its own values.
 */
export const listSharedJoinRows = async (examId, fields, keepKeys = null) => {
  const id = String(examId || '').trim();
  if (!id) return [];
  const keep = keepKeys instanceof Set && keepKeys.size ? keepKeys : null;
  const projection = { id: 1 };
  if (keep) {
    keep.forEach((key) => {
      projection[`values.${key}`] = 1;
    });
  } else {
    projection.values = 1;
  }
  // Project only join columns — exam rows store hundreds of keys the CSR grid never reads.
  const rows = await getDb()
    .collection('exam_rows')
    .find({ exam_id: id, ...rowViewMatch() })
    .project(projection)
    .toArray();
  const index = buildFieldIndex(fields);
  return rows.map((r) => ({
    id: String(r.id ?? r._id),
    values: decodeRowValuesWithIndex(r, index, keep),
  }));
};

/**
 * Lightweight id + decoded values for server-side filter matching (no user joins).
 */
export const listRowValues = async (tableId, fields, options = {}) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return [];
  const view = options.view || DEFAULT_EXAM_VIEW;
  const rows = await em.find(
    ExamRow,
    { exam_id: examId, ...rowViewMatch(view) },
    { fields: ['id', 'values'], orderBy: { sys_created_at: 'DESC' } },
  );
  return rows.map((r) => ({
    id: String(r.id ?? r._id),
    values: decodeRowValues(r, fields),
  }));
};

const resolveExamId = async (tableId) => {
  const em = getEm();
  const table = await em.findOne(ExamTable, { id: String(tableId) });
  return table?.exam_id || null;
};

const normalizePage = (page) => Math.max(1, Number.parseInt(page, 10) || 1);
const normalizeLimit = (limit) =>
  Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(limit, 10) || DEFAULT_PAGE_SIZE));

/**
 * Paginated center rows for one exam.
 * Pass `{ all: true }` for Unique import (and similar) — every center, no page-size cap.
 * Optional `search` / `searchKeys` / `filters` match across the full exam set, then page
 * (or return every match when `all: true`).
 */
export const listRows = async (tableId, fields, options = {}) => {
  const em = getEm();
  // Prefer caller-supplied examId (service already loaded the table) — skip extra ExamTable round-trip.
  const examId = options.examId != null ? String(options.examId) : await resolveExamId(tableId);
  if (!examId) {
    return { rows: [], total: 0, page: 1, limit: DEFAULT_PAGE_SIZE, totalPages: 0 };
  }

  const view = options.view || DEFAULT_EXAM_VIEW;
  const viewFilter = rowViewMatch(view);
  const search = typeof options.search === 'string' ? options.search : '';
  let searchKeys = Array.isArray(options.searchKeys) ? options.searchKeys.map(String) : undefined;
  // Auto-derive searchable keys from field defs so free-text search stays Mongo-side.
  if (search.trim() && (!searchKeys || !searchKeys.length)) {
    searchKeys = safeSearchKeysFromFields(fields);
  }
  const filters =
    options.filters && typeof options.filters === 'object' && !Array.isArray(options.filters)
      ? options.filters
      : undefined;
  const query = { search, searchKeys, filters };
  const wantsQuery = hasActiveQuery(query);
  const fetchAll = Boolean(options.all);
  const keepKeys =
    options.valueKeepKeys instanceof Set && options.valueKeepKeys.size
      ? options.valueKeepKeys
      : Array.isArray(options.valueKeepKeys) && options.valueKeepKeys.length
        ? new Set(options.valueKeepKeys.map(String).filter(Boolean))
        : null;
  const slimExtras =
    options.valueSlimExtras && typeof options.valueSlimExtras === 'object'
      ? options.valueSlimExtras
      : null;
  const match = { exam_id: examId, ...viewFilter };
  // Op/Guard Calling: soft-hidden slots/shifts stay out of the default grid (Mongo-side).
  if (options.excludeCallingHidden) {
    match.$and = [
      ...(Array.isArray(match.$and) ? match.$and : []),
      {
        $or: [
          { 'values.calling_hidden': { $exists: false } },
          { 'values.calling_hidden': false },
          { 'values.calling_hidden': { $ne: true } },
        ],
      },
    ];
  }
  // Exam Day date filter: only centers with Max Day N activity on that date.
  if (options.extraMongoMatch && typeof options.extraMongoMatch === 'object') {
    match.$and = [
      ...(Array.isArray(match.$and) ? match.$and : []),
      options.extraMongoMatch,
    ];
  }

  const pageOpts = () => ({
    page: normalizePage(options.page),
    limit: normalizeLimit(options.limit),
  });

  // Prefer Mongo-side filter + page (header filters / search) — avoid hydrating the full exam.
  if (wantsQuery) {
    const mongoExtra = buildValuesMongoMatch(query);
    if (mongoExtra != null) {
      const fullMatch = combineMongoMatch(match, mongoExtra);
      if (fetchAll) {
        const raw = (await em.find(ExamRow, fullMatch, { orderBy: { sys_created_at: 'DESC' } })).sort(
          compareCenterRows,
        );
        const userMap = await loadUsers(
          em,
          raw.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
        );
        const rows = mapRows(raw, fields, userMap, keepKeys, slimExtras);
        return { rows, total: rows.length, page: 1, limit: rows.length, totalPages: 1 };
      }
      const { page, limit } = pageOpts();
      const { total, raw } = await countAndPageRows(em, fullMatch, page, limit);
      const userMap = await loadUsers(
        em,
        raw.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
      );
      return {
        rows: mapRows(raw, fields, userMap, keepKeys, slimExtras),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit) || 1),
      };
    }
  }

  // Unique import `all` only — never hydrate the whole exam for a paginated list.
  if (fetchAll) {
    const fieldIndex = buildFieldIndex(fields);
    const raw = (await em.find(ExamRow, match, { orderBy: { sys_created_at: 'DESC' } })).sort(
      compareCenterRows,
    );
    const matched = wantsQuery
      ? raw.filter((r) => {
          const values = decodeRowValuesWithIndex(r, fieldIndex);
          if (options.excludeCallingHidden && values?.[CALLING_HIDDEN_KEY] === true) return false;
          return rowMatchesQuery(values || {}, query);
        })
      : raw;
    const userMap = await loadUsers(
      em,
      matched.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
    );
    const rows = matched.map((r) =>
      mapRow(r, fields, userMap, fieldIndex, keepKeys, slimExtras),
    );
    return { rows, total: rows.length, page: 1, limit: rows.length, totalPages: 1 };
  }

  const { page, limit } = pageOpts();
  const { total, raw } = await countAndPageRows(em, match, page, limit);
  const userMap = await loadUsers(
    em,
    raw.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
  );
  return {
    rows: mapRows(raw, fields, userMap, keepKeys, slimExtras),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit) || 1),
  };
};

/**
 * Distinct value counts for set-filter columns (Mongo aggregation).
 * For each key, other filters + search still apply, but that key’s own filter is excluded
 * so the dropdown can show full DB counts for every option (Excel-style facets).
 *
 * @returns {Promise<{ facets: Record<string, Record<string, number>> }>}
 */
export const listRowFacets = async (tableId, keys, options = {}) => {
  const em = getEm();
  const examId =
    options.examId != null ? String(options.examId) : await resolveExamId(tableId);
  if (!examId) return { facets: {} };

  const view = options.view || DEFAULT_EXAM_VIEW;
  const baseMatch = { exam_id: examId, ...rowViewMatch(view) };
  const search = typeof options.search === 'string' ? options.search : '';
  const searchKeys = Array.isArray(options.searchKeys)
    ? options.searchKeys.map(String)
    : undefined;
  const filters =
    options.filters && typeof options.filters === 'object' && !Array.isArray(options.filters)
      ? options.filters
      : {};

  const safeKeys = [
    ...new Set(
      (Array.isArray(keys) ? keys : [])
        .map((k) => String(k || '').trim())
        .filter((k) => SAFE_VALUE_KEY.test(k)),
    ),
  ].slice(0, MAX_FACET_KEYS);

  if (!safeKeys.length) return { facets: {} };

  const entries = await Promise.all(
    safeKeys.map(async (key) => {
      const filtersWithout = { ...filters };
      delete filtersWithout[key];
      const mongoExtra = buildValuesMongoMatch({
        search,
        searchKeys,
        filters: filtersWithout,
      });
      // Free-text search with no safe keys → cannot facet safely.
      if (mongoExtra == null) return [key, {}];

      const fullMatch = combineMongoMatch(baseMatch, mongoExtra);
      const path = `values.${key}`;
      const docs = await em.aggregate(ExamRow, [
        { $match: fullMatch },
        {
          $project: {
            _vals: {
              $cond: [
                { $isArray: `$${path}` },
                `$${path}`,
                [{ $ifNull: [`$${path}`, null] }],
              ],
            },
          },
        },
        { $unwind: { path: '$_vals', preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: {
              $switch: {
                branches: [
                  { case: { $eq: ['$_vals', null] }, then: FILTER_BLANK_VALUE },
                  { case: { $eq: ['$_vals', ''] }, then: FILTER_BLANK_VALUE },
                ],
                default: { $toString: '$_vals' },
              },
            },
            count: { $sum: 1 },
          },
        },
      ]);

      const counts = {};
      (docs || []).forEach((d) => {
        const id =
          d?._id == null || d._id === '' ? FILTER_BLANK_VALUE : String(d._id);
        counts[id] = Number(d.count) || 0;
      });
      return [key, counts];
    }),
  );

  return { facets: Object.fromEntries(entries) };
};

/** Lightweight center_code scan for uniqueness (no full row decode). */
export const listCenterCodes = async (tableId, fieldKey = 'center_code', options = {}) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return [];
  const key = String(fieldKey || 'center_code');
  const view = options.view || DEFAULT_EXAM_VIEW;
  const docs = await em.aggregate(ExamRow, [
    { $match: { exam_id: examId, ...rowViewMatch(view) } },
    { $project: { id: 1, code: `$values.${key}` } },
  ]);
  return (docs || []).map((d) => ({
    id: String(d.id ?? d._id),
    code: d.code,
  }));
};

/**
 * Import Update/Upsert match index: id + one values.<key> only (no full row hydrate).
 * @returns {Promise<Array<{ id: string, value: unknown }>>}
 */
export const listMatchKeyIndex = async (tableId, fieldKey, options = {}) => {
  const key = String(fieldKey || '').trim();
  if (!SAFE_VALUE_KEY.test(key)) return [];
  const em = getEm();
  const examId =
    options.examId != null ? String(options.examId) : await resolveExamId(tableId);
  if (!examId) return [];
  const view = options.view || DEFAULT_EXAM_VIEW;
  const docs = await em.aggregate(ExamRow, [
    { $match: { exam_id: examId, ...rowViewMatch(view) } },
    { $project: { id: 1, value: `$values.${key}` } },
  ]);
  return (docs || []).map((d) => ({
    id: String(d.id ?? d._id),
    value: d.value,
  }));
};

/** Exam Day uniqueness scan: center_code + exam_date pairs. */
export const listCenterDatePairs = async (
  tableId,
  { centerKey = 'center_code', dateKey = 'exam_date', view = EXAM_DAY_VIEW } = {},
) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return [];
  const docs = await em.aggregate(ExamRow, [
    { $match: { exam_id: examId, ...rowViewMatch(view) } },
    {
      $project: {
        id: 1,
        code: `$values.${centerKey}`,
        examDate: `$values.${dateKey}`,
      },
    },
  ]);
  return (docs || []).map((d) => ({
    id: String(d.id ?? d._id),
    code: d.code,
    examDate: d.examDate,
  }));
};

export const findRow = async (tableId, fields, rowId) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return null;
  const row = await em.findOne(ExamRow, { id: String(rowId), exam_id: examId });
  if (!row) return null;
  const userMap = await loadUsers(em, [row.sys_created_by, row.sys_updated_by]);
  return mapRow(row, fields, userMap);
};

export const findRowsByIds = async (tableId, fields, rowIds) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return [];
  const ids = (rowIds || []).map(String);
  const rows = await em.find(ExamRow, { exam_id: examId, id: { $in: ids } });
  const userMap = await loadUsers(em, rows.flatMap((r) => [r.sys_created_by, r.sys_updated_by]));
  return rows.map((r) => mapRow(r, fields, userMap));
};

/**
 * Lean id → values map for Calling live overlay (no user joins / field decode).
 * Returns every stored key so BCL / BOL / combined parts are available.
 */
export const listRowValuesByIds = async (tableId, rowIds) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  const map = new Map();
  if (!examId) return map;
  const ids = [...new Set((rowIds || []).map(String).filter(Boolean))];
  if (!ids.length) return map;
  const rows = await em.find(ExamRow, { exam_id: examId, id: { $in: ids } }, {
    fields: ['id', 'values'],
  });
  rows.forEach((r) => {
    const id = String(r.id ?? r._id);
    const values = r.values && typeof r.values === 'object' ? r.values : {};
    map.set(id, values);
  });
  return map;
};

const mergeSystemValues = (encoded, values) => {
  if (!values || typeof values !== 'object') return encoded;
  if (Object.prototype.hasOwnProperty.call(values, EXAM_DAY_META_KEY)) {
    encoded[EXAM_DAY_META_KEY] = values[EXAM_DAY_META_KEY];
  }
  CALLING_SYSTEM_KEYS.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      encoded[key] = values[key];
    }
  });
  return encoded;
};

export const insertRow = async (tableId, fields, values, userId, options = {}) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) throw new Error('Exam table not found');
  const encoded = {};
  fields.forEach((f) => {
    if (!(f.key in values)) return;
    encoded[f.key] = encodeCellValue(values[f.key], effectiveType(f));
  });
  mergeSystemValues(encoded, values);
  const entity = em.create(ExamRow, {
    exam_id: examId,
    row_view: persistRowView(options.view),
    sort_order: await nextSortOrder(em, examId),
    values: encoded,
    sys_created_by: userId || null,
    sys_updated_by: userId || null,
  });
  await em.persist(entity).flush();
  return String(entity.id ?? entity._id);
};

/** Insert many rows with a single flush. */
export const insertRows = async (tableId, fields, valuesList, userId, options = {}) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) throw new Error('Exam table not found');
  const rowView = persistRowView(options.view);
  // File order: row i of this batch gets the next free position + i. Chunked imports call this
  // once per chunk, and each chunk flushes before the next reads the highest position.
  const firstOrder = await nextSortOrder(em, examId);
  const entities = valuesList.map((values, i) => {
    const encoded = {};
    fields.forEach((f) => {
      if (!(f.key in values)) return;
      encoded[f.key] = encodeCellValue(values[f.key], effectiveType(f));
    });
    mergeSystemValues(encoded, values);
    return em.create(ExamRow, {
      exam_id: examId,
      row_view: rowView,
      sort_order: firstOrder + i,
      values: encoded,
      sys_created_by: userId || null,
      sys_updated_by: userId || null,
    });
  });
  entities.forEach((e) => em.persist(e));
  await em.flush();
  return entities.length;
};

/**
 * Save one or more cells on a row. Writes only the changed `values.<key>` paths with an
 * atomic `$set`, so two cell saves on the same row (Tab through cells) cannot overwrite
 * each other — a whole-`values` read-modify-write would lose the earlier cell.
 */
export const updateRow = async (tableId, fields, rowId, values, userId) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return false;
  const where = { id: String(rowId), exam_id: examId };
  // count() does not hydrate the entity, so no stale values are kept in the identity map.
  if (!(await em.count(ExamRow, where))) return false;
  const $set = valuesPatchToSet(fields, values, userId, new Date());
  await em.nativeUpdate(ExamRow, where, { $set });
  return true;
};

/** Load every row for a view (sync / admin). */
export const listAllRowsForView = async (tableId, fields, view) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return [];
  const match = { exam_id: examId, ...rowViewMatch(view) };
  const raw = await em.find(ExamRow, match, { orderBy: { sys_created_at: 'DESC' } });
  const userMap = await loadUsers(
    em,
    raw.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
  );
  return raw.map((r) => mapRow(r, fields, userMap));
};

/**
 * Lightweight rows for sync (id + values only — no user joins).
 * Optional offset/limit for chunked Calling sync progress.
 */
export const listAllRowValuesForView = async (tableId, fields, view, options = {}) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return [];
  const match = { exam_id: examId, ...rowViewMatch(view) };
  const offset = Math.max(0, Number(options.offset) || 0);
  const limitRaw = Number(options.limit);
  const findOpts = { orderBy: { sys_created_at: 'ASC' } };
  if (Number.isFinite(limitRaw) && limitRaw > 0) {
    findOpts.limit = Math.floor(limitRaw);
    findOpts.offset = offset;
  }
  const raw = await em.find(ExamRow, match, findOpts);
  return raw.map((r) => ({
    id: String(r.id ?? r._id),
    values: decodeRowValues(r, fields),
  }));
};

export const countRowsForView = async (tableId, view) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return 0;
  return em.count(ExamRow, { exam_id: examId, ...rowViewMatch(view) });
};

/** Build a Mongo `$set` for dotted `values.*` keys from a patch bag (no hydrate). */
const valuesPatchToSet = (fields, values, userId, now) => {
  const bag = values && typeof values === 'object' ? values : {};
  const $set = {
    sys_updated_by: userId || null,
    sys_updated_at: now,
  };
  (fields || []).forEach((f) => {
    if (!(f.key in bag)) return;
    $set[`values.${f.key}`] = encodeCellValue(bag[f.key], effectiveType(f));
  });
  if (Object.prototype.hasOwnProperty.call(bag, EXAM_DAY_META_KEY)) {
    $set[`values.${EXAM_DAY_META_KEY}`] = bag[EXAM_DAY_META_KEY];
  }
  CALLING_SYSTEM_KEYS.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(bag, key)) {
      $set[`values.${key}`] = bag[key];
    }
  });
  Object.keys(bag).forEach((key) => {
    if ($set[`values.${key}`] !== undefined) return;
    if ((fields || []).some((f) => f.key === key)) return;
    if (!SAFE_VALUE_KEY.test(key) && key !== EXAM_DAY_META_KEY) return;
    $set[`values.${key}`] = bag[key];
  });
  return $set;
};

/**
 * Apply different value bags to many rows via bulkWrite `$set` (no full-document hydrate).
 * `patches`: [{ id, values }]
 */
export const updateRowsIndividual = async (tableId, fields, patches, userId, { chunkSize = 500 } = {}) => {
  const examId = await resolveExamId(tableId);
  if (!examId) return 0;
  const list = Array.isArray(patches) ? patches.filter((p) => p?.id) : [];
  if (!list.length) return 0;
  const size = Math.max(50, Math.min(2000, Number(chunkSize) || 500));
  const now = new Date();
  const col = getDb().collection('exam_rows');
  let touched = 0;
  for (let i = 0; i < list.length; i += size) {
    const slice = list.slice(i, i + size);
    const ops = slice
      .map((patch) => {
        const $set = valuesPatchToSet(fields, patch.values, userId, now);
        if (Object.keys($set).length <= 2) return null; // only audit fields
        const filter = nativeRowIdFilter(examId, patch.id);
        if (!filter) return null;
        return {
          updateOne: {
            filter,
            update: { $set },
          },
        };
      })
      .filter(Boolean);
    if (!ops.length) continue;
    const res = await col.bulkWrite(ops, { ordered: false });
    // Do not fall back to ops.length — that hid 0-match no-ops as "updated N".
    touched += Number(res?.matchedCount ?? res?.modifiedCount ?? 0) || 0;
  }
  return touched;
};

/** Insert many rows in chunks (avoids one huge flush for 5k–200k Calling sync). */
export const insertRowsChunked = async (
  tableId,
  fields,
  valuesList,
  userId,
  options = {},
  { chunkSize = 1000 } = {},
) => {
  const list = Array.isArray(valuesList) ? valuesList : [];
  if (!list.length) return 0;
  const size = Math.max(50, Math.min(2000, Number(chunkSize) || 1000));
  let total = 0;
  for (let i = 0; i < list.length; i += size) {
    total += await insertRows(tableId, fields, list.slice(i, i + size), userId, options);
    // Free identity map between large chunks.
    try {
      getEm().clear();
    } catch {
      /* ignore */
    }
  }
  return total;
};

/**
 * Apply the same values patch to many rows (Mass Edit) via native `$set`.
 * `rowIds: null` → every shared row for this exam; otherwise only those ids.
 */
export const updateRowsBulk = async (tableId, fields, values, userId, rowIds = null) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return 0;
  if (Array.isArray(rowIds) && rowIds.length === 0) return 0;

  const now = new Date();
  const $set = valuesPatchToSet(fields, values, userId, now);
  if (Object.keys($set).length <= 2) return 0;

  const affectedOf = (res) => {
    if (typeof res === 'number') return res;
    return Number(res?.affectedRows ?? res?.modifiedCount ?? res?.matchedCount ?? 0) || 0;
  };

  if (Array.isArray(rowIds) && rowIds.length) {
    const chunkSize = 500;
    let touched = 0;
    const ids = rowIds.map(String);
    for (let i = 0; i < ids.length; i += chunkSize) {
      const slice = ids.slice(i, i + chunkSize);
      touched += affectedOf(
        await em.nativeUpdate(ExamRow, { exam_id: examId, id: { $in: slice } }, { $set }),
      );
    }
    return touched || ids.length;
  }

  return (
    affectedOf(
      await em.nativeUpdate(ExamRow, { exam_id: examId, ...rowViewMatch() }, { $set }),
    ) || 0
  );
};

export const deleteRows = async (tableId, rowIds) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return 0;
  const ids = (rowIds || []).map(String);
  return em.nativeDelete(ExamRow, { exam_id: examId, id: { $in: ids } });
};

/** Delete every shared Center-list row for this exam (not Exam Day snapshots). */
export const deleteAllSharedRows = async (tableId) => {
  const em = getEm();
  const examId = await resolveExamId(tableId);
  if (!examId) return 0;
  return em.nativeDelete(ExamRow, { exam_id: examId, ...rowViewMatch() });
};

/**
 * Return the Set of exam_ids where `userId` appears in any userTags assignee column
 * on that exam's Center-list rows.
 */
export const findAssignedExamIds = async (userId) => {
  const uid = String(userId || '').trim();
  if (!uid) return new Set();
  const em = getEm();
  const tables = await em.find(ExamTable, {}, { fields: ['exam_id', 'fields', 'view_configs'] });
  const keySet = new Set();
  for (const t of tables) {
    // Same merged view as the rest of the server (per-tab view_configs + legacy root fields).
    const allFields = allFieldsFromTableSnapshot({ viewConfigs: readViewConfigs(t) });
    for (const f of allFields) {
      if (f?.optionsSource === 'userTags' && f.key) keySet.add(f.key);
    }
  }
  if (!keySet.size) return new Set();
  // Assignee cells can hold one id, an array of ids, or a comma / unit-separator list (see encodeCellValue),
  // so match the id as a whole token inside the stored value instead of exact equality.
  const escaped = uid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const token = new RegExp(`(^|[,\\x1f\\s\\[\\]"])${escaped}($|[,\\x1f\\s\\[\\]"])`);
  const orConds = [...keySet].map((key) => ({ [`values.${key}`]: { $regex: token.source } }));
  const docs = await em.aggregate(ExamRow, [
    { $match: { $or: orConds } },
    { $group: { _id: '$exam_id' } },
  ]);
  return new Set(docs.map((d) => String(d._id || '')).filter(Boolean));
};
