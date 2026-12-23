/**
 * Op/Guard Calling — dedicated Mongo collection `exam_calling_rows`.
 * Linked to Center list via center_row_id (+ date_id / slot / shift_id).
 */

import {
  CALLING_CENTER_ROW_ID_KEY,
  CALLING_DATE_ID_KEY,
  CALLING_HIDDEN_KEY,
  CALLING_SHIFT_ID_KEY,
  CALLING_SLOT_KEY,
  CALLING_SORT_SLOT_KEY,
  CALLING_SYSTEM_KEYS,
  CENTER_CODE_KEY,
  callingPhoneValueVariants,
  normalizeCallingPhone,
  normalizeSortCenterCode,
} from '@exam-view/shared';
import { getDb, getEm } from '../../../database/connection.js';
import { ExamCallingRow, ExamRow, User } from '../../../database/entities/index.js';
import { encodeCellValue, decodeCellValue } from '../exams/exam.repository.js';
import {
  buildValuesMongoMatch,
  combineMongoMatch,
  hasActiveQuery,
  rowMatchesQuery,
  safeSearchKeysFromFields,
} from './rowFilterMatch.js';
import { effectiveType, nativeRowIdFilter } from './exam-table.repository.js';
import { notifyCallingChanged } from './calling-change.bus.js';

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;

/**
 * Calling list / export sort — aligned with compound index
 * (exam_id, hidden, date_id, sort_center_code, slot).
 * Do NOT add sys_created_at here: that forces a 32MB in-memory sort on large exams.
 */
const CALLING_LIST_SORT = {
  date_id: 1,
  sort_center_code: 1,
  slot: 1,
};

const callingCol = () => getDb().collection('exam_calling_rows');

/**
 * Full Calling reads (Excel export / sync lite). Prefer index-friendly find;
 * fall back to aggregation with allowDiskUse when Mongo still needs external sort.
 */
const findCallingSortedAll = async (match) => {
  const col = callingCol();
  const filter = match || {};
  try {
    return await col
      .find(filter)
      .sort(CALLING_LIST_SORT)
      .allowDiskUse(true)
      .toArray();
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (!/allowDiskUse|memory limit|external sorting/i.test(msg)) throw err;
    return col
      .aggregate([{ $match: filter }, { $sort: CALLING_LIST_SORT }], { allowDiskUse: true })
      .toArray();
  }
};

const USER_LABEL_FIELDS = ['_id', 'first_name', 'last_name', 'email'];

const normalizePage = (page) => Math.max(1, Number(page) || 1);
const normalizeLimit = (limit) => {
  const n = Number(limit);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_PAGE_SIZE;
  return Math.min(MAX_PAGE_SIZE, Math.floor(n));
};

const userLabel = (first, last, email) =>
  [first, last].filter(Boolean).join(' ').trim() || email || '';

const loadUsers = async (em, ids) => {
  const unique = [...new Set(ids.filter(Boolean).map(String))];
  if (!unique.length) return new Map();
  const users = await em.find(User, { _id: { $in: unique } }, { fields: USER_LABEL_FIELDS });
  return new Map(users.map((u) => [String(u._id), u]));
};

/**
 * Count + page slice. Never use $facet+$sort — inner facet sorts ignore allowDiskUse
 * and blow the 32MB limit on deep pages (e.g. page 75).
 */
const countAndPageCallingRows = async (_em, match, page, limit) => {
  const col = callingCol();
  const offset = (page - 1) * limit;
  const filter = match || {};
  const total = await col.countDocuments(filter);
  let raw;
  try {
    raw = await col
      .find(filter)
      .sort(CALLING_LIST_SORT)
      .allowDiskUse(true)
      .skip(offset)
      .limit(limit)
      .toArray();
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (!/allowDiskUse|memory limit|external sorting/i.test(msg)) throw err;
    raw = await col
      .aggregate(
        [
          { $match: filter },
          { $sort: CALLING_LIST_SORT },
          { $skip: offset },
          { $limit: limit },
        ],
        { allowDiskUse: true },
      )
      .toArray();
  }
  return { total: Number(total) || 0, raw: Array.isArray(raw) ? raw : [] };
};

const decodeValues = (raw, fields, keepKeys = null) => {
  const fieldByKey = new Map((fields || []).map((f) => [f.key, f]));
  const stored = raw.values || {};
  const keep = keepKeys instanceof Set && keepKeys.size ? keepKeys : null;
  const values = {};
  const keys = keep
    ? new Set([...keep, ...CALLING_SYSTEM_KEYS])
    : new Set([...(fields || []).map((f) => f.key), ...Object.keys(stored)]);
  keys.forEach((key) => {
    const field = fieldByKey.get(key);
    if (field) {
      if (!Object.prototype.hasOwnProperty.call(stored, key)) return;
      values[key] = decodeCellValue(stored[key], effectiveType(field));
    } else if (Object.prototype.hasOwnProperty.call(stored, key)) {
      values[key] = stored[key];
    }
  });
  // Mirror top-level link fields into values for API/client compatibility.
  if (raw.center_row_id != null && values[CALLING_CENTER_ROW_ID_KEY] == null) {
    values[CALLING_CENTER_ROW_ID_KEY] = raw.center_row_id;
  }
  if (raw.date_id != null && values[CALLING_DATE_ID_KEY] == null) {
    values[CALLING_DATE_ID_KEY] = raw.date_id;
  }
  if (raw.slot != null && values[CALLING_SLOT_KEY] == null) {
    values[CALLING_SLOT_KEY] = raw.slot;
  }
  if (raw.shift_id != null && values[CALLING_SHIFT_ID_KEY] == null) {
    values[CALLING_SHIFT_ID_KEY] = raw.shift_id;
  }
  if (values[CALLING_HIDDEN_KEY] == null) {
    values[CALLING_HIDDEN_KEY] = Boolean(raw.hidden);
  }
  return values;
};

const mapRow = (raw, fields, userMap, keepKeys = null) => {
  const created = userMap?.get(String(raw.sys_created_by || ''));
  const updated = userMap?.get(String(raw.sys_updated_by || ''));
  const createdLabel = created
    ? userLabel(created.first_name, created.last_name, created.email)
    : '';
  return {
    id: String(raw.id ?? raw._id),
    values: decodeValues(raw, fields, keepKeys),
    createdAt: raw.sys_created_at,
    updatedAt: raw.sys_updated_at,
    createdByLabel: createdLabel,
    updatedByLabel: updated
      ? userLabel(updated.first_name, updated.last_name, updated.email) || createdLabel
      : createdLabel,
    centerRowId: raw.center_row_id || null,
    dateId: raw.date_id || null,
    naturalKey: raw.natural_key || null,
    hidden: Boolean(raw.hidden),
  };
};

const encodeValues = (fields, values) => {
  const encoded = {};
  const source = values && typeof values === 'object' ? values : {};
  (fields || []).forEach((f) => {
    if (!(f.key in source)) return;
    encoded[f.key] = encodeCellValue(source[f.key], effectiveType(f));
  });
  CALLING_SYSTEM_KEYS.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(source, key)) encoded[key] = source[key];
  });
  // Persist any other keys already on the bag (labels, shared copies).
  Object.keys(source).forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(encoded, key)) return;
    if ((fields || []).some((f) => f.key === key)) return;
    encoded[key] = source[key];
  });
  return encoded;
};

const linkFromValues = (values, naturalKey) => {
  const bag = values && typeof values === 'object' ? values : {};
  // Prefer global sort slot (category expand: Male block then Female) over per-category slot.
  const sortRaw = bag[CALLING_SORT_SLOT_KEY];
  const slotRaw = bag[CALLING_SLOT_KEY];
  const sortNum = sortRaw == null || sortRaw === '' ? null : Number(sortRaw);
  const slotNum = slotRaw == null || slotRaw === '' ? null : Number(slotRaw);
  const listSlot = Number.isFinite(sortNum) ? sortNum : Number.isFinite(slotNum) ? slotNum : null;
  const sortCenter = normalizeSortCenterCode(bag[CENTER_CODE_KEY]);
  return {
    center_row_id: String(bag[CALLING_CENTER_ROW_ID_KEY] || '').trim() || null,
    date_id: String(bag[CALLING_DATE_ID_KEY] || '').trim() || null,
    slot: listSlot,
    shift_id: String(bag[CALLING_SHIFT_ID_KEY] || '').trim() || null,
    sort_center_code: sortCenter || null,
    natural_key: String(naturalKey || '').trim(),
    hidden: Boolean(bag[CALLING_HIDDEN_KEY]),
  };
};

export const listRows = async (examId, fields, options = {}) => {
  const em = getEm();
  const eid = String(examId || '');
  if (!eid) {
    return { rows: [], total: 0, page: 1, limit: DEFAULT_PAGE_SIZE, totalPages: 0 };
  }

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
  const excludeHidden = Boolean(options.excludeCallingHidden);
  const keepKeys =
    options.valueKeepKeys instanceof Set && options.valueKeepKeys.size
      ? options.valueKeepKeys
      : Array.isArray(options.valueKeepKeys) && options.valueKeepKeys.length
        ? new Set(options.valueKeepKeys.map(String).filter(Boolean))
        : null;

  const match = { exam_id: eid };
  // Equality (not $ne) so (exam_id, hidden, date_id, sort_center_code, slot) can cover sort.
  if (excludeHidden) match.hidden = false;

  // Prefer Mongo-side filter + page so we never hydrate ~10k+ rows for a header filter.
  if (wantsQuery) {
    // Exact center_code → indexed sort_center_code (avoids regex scan on values).
    let mongoQuery = query;
    let centerEquals = null;
    const centerFilter = query.filters?.[CENTER_CODE_KEY];
    if (centerFilter && typeof centerFilter === 'object') {
      let sortedCodes = [];
      if (
        centerFilter.op === 'equals' &&
        centerFilter.value != null &&
        String(centerFilter.value).trim() !== ''
      ) {
        const sorted = normalizeSortCenterCode(centerFilter.value);
        if (sorted) sortedCodes = [sorted];
      } else if (centerFilter.op === 'in' && Array.isArray(centerFilter.value)) {
        const blank = centerFilter.value.some((v) => !String(v ?? '').trim() || String(v) === '__dt_blank__');
        if (!blank) {
          sortedCodes = [
            ...new Set(centerFilter.value.map((v) => normalizeSortCenterCode(v)).filter(Boolean)),
          ];
        }
      }
      if (sortedCodes.length) {
        centerEquals =
          sortedCodes.length === 1
            ? { sort_center_code: sortedCodes[0] }
            : { sort_center_code: { $in: sortedCodes } };
        const restFilters = { ...query.filters };
        delete restFilters[CENTER_CODE_KEY];
        mongoQuery = { ...query, filters: restFilters };
      }
    }
    const mongoExtra = buildValuesMongoMatch(mongoQuery);
    if (mongoExtra != null) {
      const valuesMatch = centerEquals
        ? combineMongoMatch(centerEquals, mongoExtra)
        : mongoExtra;
      const fullMatch = combineMongoMatch(match, valuesMatch);
      if (fetchAll) {
        const raw = await findCallingSortedAll(fullMatch);
        const userMap = await loadUsers(
          em,
          raw.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
        );
        const rows = raw.map((r) => mapRow(r, fields, userMap, keepKeys));
        return { rows, total: rows.length, page: 1, limit: rows.length, totalPages: 1 };
      }
      const page = normalizePage(options.page);
      const limit = normalizeLimit(options.limit);
      const { total, raw } = await countAndPageCallingRows(em, fullMatch, page, limit);
      const userMap = await loadUsers(
        em,
        raw.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
      );
      return {
        rows: raw.map((r) => mapRow(r, fields, userMap, keepKeys)),
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit) || 1),
      };
    }
  }

  // Full export / Unique-style `all` only — never hydrate the whole exam for a page.
  if (fetchAll) {
    const raw = await findCallingSortedAll(match);
    const matched = wantsQuery
      ? raw.filter((r) => rowMatchesQuery(decodeValues(r, fields), query))
      : raw;
    const userMap = await loadUsers(
      em,
      matched.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
    );
    const rows = matched.map((r) => mapRow(r, fields, userMap, keepKeys));
    return { rows, total: rows.length, page: 1, limit: rows.length, totalPages: 1 };
  }

  const page = normalizePage(options.page);
  const limit = normalizeLimit(options.limit);
  const { total, raw } = await countAndPageCallingRows(em, match, page, limit);
  const userMap = await loadUsers(
    em,
    raw.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
  );
  return {
    rows: raw.map((r) => mapRow(r, fields, userMap, keepKeys)),
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit) || 1),
  };
};

/**
 * Calling rows for a Center-CSR join. Projects stored values only — no user labels,
 * sort, or live Center overlay. Pass centerCodes to stay on the indexed sort key.
 */
export const listJoinRows = async (examId, fields, { centerCodes, keepKeys } = {}) => {
  const eid = String(examId || '').trim();
  if (!eid) return [];
  const match = { exam_id: eid, hidden: { $ne: true } };
  const codes = Array.isArray(centerCodes)
    ? [...new Set(centerCodes.map((c) => normalizeSortCenterCode(c)).filter(Boolean))]
    : [];
  if (Array.isArray(centerCodes)) {
    if (!codes.length) return [];
    match.sort_center_code = codes.length === 1 ? codes[0] : { $in: codes };
  }
  const keep = keepKeys instanceof Set && keepKeys.size ? keepKeys : null;
  const projection = {
    id: 1,
    center_row_id: 1,
    date_id: 1,
    slot: 1,
    shift_id: 1,
    hidden: 1,
  };
  if (keep) {
    keep.forEach((key) => {
      projection[`values.${key}`] = 1;
    });
  } else {
    projection.values = 1;
  }
  const raw = await callingCol().find(match).project(projection).toArray();
  return raw.map((r) => ({
    id: String(r.id ?? r._id),
    values: decodeValues(r, fields, keep),
  }));
};

export const findRow = async (examId, fields, rowId) => {
  const em = getEm();
  const row = await em.findOne(ExamCallingRow, {
    exam_id: String(examId),
    id: String(rowId),
  });
  if (!row) return null;
  const userMap = await loadUsers(em, [row.sys_created_by, row.sys_updated_by]);
  return mapRow(row, fields, userMap);
};

export const findRowsByIds = async (examId, fields, rowIds) => {
  const em = getEm();
  const ids = (rowIds || []).map(String);
  if (!ids.length) return [];
  const rows = await em.find(ExamCallingRow, {
    exam_id: String(examId),
    id: { $in: ids },
  });
  const userMap = await loadUsers(
    em,
    rows.flatMap((r) => [r.sys_created_by, r.sys_updated_by]),
  );
  return rows.map((r) => mapRow(r, fields, userMap));
};

/** Lite sync load — id + values / link fields, no user joins. */
/**
 * Sync lookup bag — order does not matter (keyed by natural_key).
 * Avoid sorted full-table reads: that hit Mongo's 32MB sort cap and aborted the
 * final Calling sync batch (~last 141 centers / ~2k slots on large exams).
 */
export const listAllLite = async (examId, fields) => {
  const raw = await callingCol().find({ exam_id: String(examId) }).toArray();
  return raw.map((r) => mapRow(r, fields, null));
};

/**
 * Lightweight rows for phone×center uniqueness on one exam date.
 * Prefer `date_id` (indexed); fall back to all rows when date is display-only.
 * Used for bulk create/patch (one read per date). Prefer `findOtherCenterWithPhone` for single saves.
 */
export const listPhoneCenterIndex = async (examId, { dateId = '', phoneKeys = [] } = {}) => {
  const eid = String(examId || '');
  if (!eid) return [];
  const match = { exam_id: eid };
  const did = String(dateId || '').trim();
  if (did) match.date_id = did;
  const keys = [...new Set((phoneKeys || []).map(String).filter(Boolean))];
  const projection = {
    id: 1,
    _id: 1,
    date_id: 1,
    sort_center_code: 1,
    [`values.${CENTER_CODE_KEY}`]: 1,
    [`values.${CALLING_DATE_ID_KEY}`]: 1,
    'values.exam_date': 1,
  };
  keys.forEach((k) => {
    projection[`values.${k}`] = 1;
  });
  const raw = await callingCol().find(match, { projection }).toArray();
  return (raw || []).map((r) => {
    const bag = r.values && typeof r.values === 'object' ? r.values : {};
    return {
      id: String(r.id ?? r._id),
      date_id: r.date_id || bag[CALLING_DATE_ID_KEY] || null,
      sort_center_code: r.sort_center_code || null,
      values: bag,
    };
  });
};

/**
 * Hot path for one cell save: indexed `exam_id` + `date_id`, then `$in` on phone variants.
 * Returns a lite row if another center already has this number on that date.
 */
export const findOtherCenterWithPhone = async (
  examId,
  { dateId = '', phoneKeys = [], phone = '', centerCode = '', excludeIds = [] } = {},
) => {
  const eid = String(examId || '');
  const keys = [...new Set((phoneKeys || []).map(String).filter(Boolean))];
  const wanted = normalizeCallingPhone(phone);
  const variants = callingPhoneValueVariants(phone);
  if (!eid || !wanted || !keys.length || !variants.length) return null;

  const match = { exam_id: eid };
  const did = String(dateId || '').trim();
  if (did) match.date_id = did;
  match.$or = keys.map((k) => ({ [`values.${k}`]: { $in: variants } }));

  const exclude = new Set((excludeIds || []).map(String).filter(Boolean));
  const centerNorm = String(centerCode || '')
    .trim()
    .toLowerCase();

  const projection = {
    id: 1,
    _id: 1,
    date_id: 1,
    sort_center_code: 1,
    [`values.${CENTER_CODE_KEY}`]: 1,
    [`values.${CALLING_DATE_ID_KEY}`]: 1,
    'values.exam_date': 1,
  };
  keys.forEach((k) => {
    projection[`values.${k}`] = 1;
  });

  const raw = await callingCol().find(match, { projection }).limit(40).toArray();
  for (const r of raw || []) {
    const id = String(r.id ?? r._id);
    if (exclude.has(id)) continue;
    const bag = r.values && typeof r.values === 'object' ? r.values : {};
    const otherCenter = String(bag[CENTER_CODE_KEY] || r.sort_center_code || '')
      .trim()
      .toLowerCase();
    if (!otherCenter || (centerNorm && otherCenter === centerNorm)) continue;
    const hitKey = keys.find((k) => normalizeCallingPhone(bag[k]) === wanted);
    if (!hitKey) continue;
    return {
      id,
      date_id: r.date_id || bag[CALLING_DATE_ID_KEY] || null,
      sort_center_code: r.sort_center_code || null,
      values: bag,
      phoneKey: hitKey,
    };
  }
  return null;
};

/** Visible Calling rows (not soft-hidden) — used for post-sync completeness checks. */
export const countVisible = async (examId) => {
  const eid = String(examId || '');
  if (!eid) return 0;
  return callingCol().countDocuments({ exam_id: eid, hidden: false });
};

/**
 * Backfill `sort_center_code` for rows missing it (one-shot per exam on sync first batch).
 * Reads center_code from values; uses nativeUpdate in chunks.
 */
export const backfillSortCenterCodes = async (examId, { chunkSize = 1000 } = {}) => {
  const em = getEm();
  const eid = String(examId || '');
  if (!eid) return 0;
  // Only fields needed to derive sort_center_code — not full Calling docs.
  const missing = await em.find(
    ExamCallingRow,
    {
      exam_id: eid,
      $or: [{ sort_center_code: null }, { sort_center_code: '' }],
    },
    { fields: ['id', 'values', 'sort_center_code'] },
  );
  if (!missing.length) return 0;
  const size = Math.max(50, Math.min(2000, Number(chunkSize) || 1000));
  const col = getDb().collection('exam_calling_rows');
  let touched = 0;
  for (let i = 0; i < missing.length; i += size) {
    const slice = missing.slice(i, i + size);
    const ops = [];
    for (const row of slice) {
      const bag = row.values && typeof row.values === 'object' ? row.values : {};
      const next = normalizeSortCenterCode(bag[CENTER_CODE_KEY]);
      if (!next) continue;
      if (String(row.sort_center_code || '') === next) continue;
      const filter = nativeRowIdFilter(eid, row.id ?? row._id);
      if (!filter) continue;
      ops.push({
        updateOne: {
          filter,
          update: { $set: { sort_center_code: next } },
        },
      });
    }
    if (!ops.length) continue;
    const res = await col.bulkWrite(ops, { ordered: false });
    touched += Number(res?.matchedCount ?? res?.modifiedCount ?? 0) || 0;
  }
  return touched;
};

/** Lite sync load scoped to centers in the current chunk (avoids O(n²) full-table reads). */
export const listLiteByCenterRowIds = async (examId, fields, centerRowIds) => {
  const em = getEm();
  const ids = [...new Set((centerRowIds || []).map(String).filter(Boolean))];
  if (!ids.length) return [];
  const raw = await em.find(ExamCallingRow, {
    exam_id: String(examId),
    center_row_id: { $in: ids },
  });
  return raw.map((r) => mapRow(r, fields, null));
};

export const insertRow = async (examId, fields, values, userId, { naturalKey } = {}) => {
  const em = getEm();
  const encoded = encodeValues(fields, values);
  const link = linkFromValues(values, naturalKey || encoded.natural_key);
  if (!link.natural_key) {
    throw new Error('Calling row requires a natural_key');
  }
  const entity = em.create(ExamCallingRow, {
    exam_id: String(examId),
    ...link,
    values: encoded,
    sys_created_by: userId || null,
    sys_updated_by: userId || null,
  });
  await em.persist(entity).flush();
  notifyCallingChanged(examId);
  return String(entity.id ?? entity._id);
};

export const insertRowsChunked = async (
  examId,
  fields,
  items,
  userId,
  { chunkSize = 1000 } = {},
) => {
  const em = getEm();
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return 0;
  const size = Math.max(50, Math.min(2000, Number(chunkSize) || 1000));
  let total = 0;
  const now = new Date();
  for (let i = 0; i < list.length; i += size) {
    const slice = list.slice(i, i + size);
    const docs = slice.map((item) => {
      const values = item?.values || item;
      const naturalKey = item?.naturalKey || item?.key;
      const encoded = encodeValues(fields, values);
      const link = linkFromValues(values, naturalKey);
      return {
        exam_id: String(examId),
        ...link,
        values: encoded,
        sys_created_by: userId || null,
        sys_updated_by: userId || null,
        sys_created_at: now,
        sys_updated_at: now,
      };
    });
    await em.insertMany(ExamCallingRow, docs);
    total += docs.length;
  }
  if (total) notifyCallingChanged(examId);
  return total;
};

export const updateRow = async (examId, fields, rowId, values, userId, { naturalKey } = {}) => {
  const em = getEm();
  const row = await em.findOne(ExamCallingRow, {
    exam_id: String(examId),
    id: String(rowId),
  });
  if (!row) return false;
  const encoded = encodeValues(fields, values);
  const link = linkFromValues(values, naturalKey || row.natural_key);
  em.assign(row, {
    ...link,
    natural_key: link.natural_key || row.natural_key,
    values: encoded,
    sys_updated_by: userId || null,
    sys_updated_at: new Date(),
  });
  await em.flush();
  notifyCallingChanged(examId);
  return true;
};

export const updateRowsIndividual = async (
  examId,
  fields,
  patches,
  userId,
  { chunkSize = 500 } = {},
) => {
  const eid = String(examId || '');
  const list = Array.isArray(patches) ? patches.filter((p) => p?.id) : [];
  if (!eid || !list.length) return 0;
  const size = Math.max(50, Math.min(2000, Number(chunkSize) || 500));
  const now = new Date();
  const col = getDb().collection('exam_calling_rows');
  let touched = 0;

  for (let i = 0; i < list.length; i += size) {
    const slice = list.slice(i, i + size);
    const ops = slice.map((patch) => {
      const values = patch.values && typeof patch.values === 'object' ? patch.values : {};
      const encoded = encodeValues(fields, values);
      const link = linkFromValues(values, patch.naturalKey);
      // Dotted $set merges into values — never replace the whole bag (would drop other columns).
      const $set = {
        sys_updated_by: userId || null,
        sys_updated_at: now,
      };
      Object.entries(encoded).forEach(([key, val]) => {
        $set[`values.${key}`] = val;
      });
      if (link.center_row_id != null || values[CALLING_CENTER_ROW_ID_KEY] != null) {
        $set.center_row_id = link.center_row_id;
      }
      if (link.date_id != null || values[CALLING_DATE_ID_KEY] != null) $set.date_id = link.date_id;
      if (
        link.slot != null ||
        values[CALLING_SLOT_KEY] != null ||
        values[CALLING_SORT_SLOT_KEY] != null
      ) {
        $set.slot = link.slot;
      }
      if (link.shift_id != null || values[CALLING_SHIFT_ID_KEY] != null) {
        $set.shift_id = link.shift_id;
      }
      if (link.sort_center_code != null || values[CENTER_CODE_KEY] != null) {
        $set.sort_center_code = link.sort_center_code;
      }
      if (Object.prototype.hasOwnProperty.call(values, CALLING_HIDDEN_KEY)) {
        $set.hidden = link.hidden;
      }
      if (link.natural_key) $set.natural_key = link.natural_key;
      const filter = nativeRowIdFilter(eid, patch.id);
      if (!filter) return null;
      return {
        updateOne: {
          filter,
          update: { $set },
        },
      };
    }).filter(Boolean);
    if (!ops.length) continue;
    const res = await col.bulkWrite(ops, { ordered: false });
    touched += Number(res?.matchedCount ?? res?.modifiedCount ?? 0) || 0;
  }
  if (touched) notifyCallingChanged(eid);
  return touched;
};

export const deleteRows = async (examId, rowIds) => {
  const em = getEm();
  const ids = (rowIds || []).map(String).filter(Boolean);
  if (!ids.length) return 0;
  const count = await em.nativeDelete(ExamCallingRow, {
    exam_id: String(examId),
    id: { $in: ids },
  });
  if (count) notifyCallingChanged(examId);
  return count;
};

export const deleteAllForExam = async (examId) => {
  const em = getEm();
  const count = await em.nativeDelete(ExamCallingRow, { exam_id: String(examId) });
  if (count) notifyCallingChanged(examId);
  return count;
};

/**
 * Remove leftover Calling docs from exam_rows (row_view was used before exam_calling_rows).
 * Copies any missing rows into exam_calling_rows, then deletes all exam_rows with that row_view.
 */
export const migrateLegacyFromExamRows = async (examId, fields, userId) => {
  const em = getEm();
  const eid = String(examId);
  const legacyView = 'operator-guard-calling';
  const legacy = await em.find(ExamRow, {
    exam_id: eid,
    row_view: legacyView,
  });
  if (!legacy.length) return { migrated: 0, deleted: 0 };

  const existing = await em.find(ExamCallingRow, { exam_id: eid }, { fields: ['natural_key'] });
  const have = new Set(existing.map((r) => String(r.natural_key || '')));

  const toInsert = [];
  legacy.forEach((row, index) => {
    const values = decodeValues(row, fields);
    const naturalKey =
      [
        values[CALLING_CENTER_ROW_ID_KEY] || '',
        values[CALLING_DATE_ID_KEY] || '',
        values[CALLING_SHIFT_ID_KEY] || '',
        values[CALLING_SLOT_KEY] ?? '',
      ].join('::') || `legacy::${String(row.id ?? row._id)}::${index}`;
    if (have.has(naturalKey)) return;
    have.add(naturalKey);
    toInsert.push({ values, naturalKey });
  });

  let migrated = 0;
  if (toInsert.length) {
    migrated = await insertRowsChunked(eid, fields, toInsert, userId);
  }
  // Always wipe exam_rows.row_view = operator-guard-calling for this exam.
  const deleted = await em.nativeDelete(ExamRow, {
    exam_id: eid,
    row_view: legacyView,
  });
  return { migrated, deleted };
};

/** Delete every exam_rows doc still tagged row_view=operator-guard-calling (all exams). */
export const purgeLegacyCallingRowView = async () => {
  const em = getEm();
  return em.nativeDelete(ExamRow, { row_view: 'operator-guard-calling' });
};
