import { DEFAULT_EXAM_VIEW, examViewTableId, seesAllTaggedRows, supportsServerUniqueRollup } from '@exam-view/shared';
import { successResponse } from '../../../core/response.js';
import { emitExamTableEvent } from '../../../core/socket.js';
import { broadcastRowUpdated } from './exam-table.live.js';
import * as service from './exam-table.service.js';
import * as examService from '../exams/exam.service.js';
import {
  assertTable,
  assertRowVisible,
  assertWritable,
  assigneeFieldKeys,
  autoFillKeys,
  rowVisible,
  stripHidden,
  writableValues,
} from '../../../core/access.js';

const DEFAULT_ROW_PAGE_SIZE = 100;
const MAX_ROW_PAGE_SIZE = 500;

/**
 * True when this user's rows must be filtered one by one (row rules or assignee tags).
 * Those rules are not in Mongo, so paging must happen AFTER filtering to keep totals right.
 */
const needsVisibilityFilter = (req, tableId, defs) => {
  if (req.access?.superAdmin) return false;
  const t = req.access?.tables?.[tableId];
  if (t?.rowScopes?.length || t?.denyRowScopes?.length) return true;
  if (seesAllTaggedRows(req.access, tableId)) return false;
  return assigneeFieldKeys(defs).length > 0;
};

const TABLE = 'exam_rows';

const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    return successResponse(res, await fn(req), status);
  } catch (error) {
    next(error);
  }
};

/** Explore data is only reachable through an exam the user can see. Returns access exam for cache gate reuse. */
const assertExamVisible = async (req) => {
  assertTable(req, 'exams', 'view');
  const exam = await examService.getExamForAccess(req.params.examId);
  assertRowVisible(req, 'exams', { ...(exam.values || {}), __id: exam.id });
  return exam;
};

const ruleValues = (req, row) => ({ ...(row?.values || {}), __id: row?.id, __exam_id: req.params.examId });

const viewOf = (req, bodyFirst = false) => {
  if (bodyFirst) return req.body?.view || req.query?.view || DEFAULT_EXAM_VIEW;
  return req.query?.view || req.body?.view || DEFAULT_EXAM_VIEW;
};

const tableOf = (req, bodyFirst = false) => examViewTableId(viewOf(req, bodyFirst));

const forClient = (req, row, tableId = TABLE) => (row ? { ...row, values: stripHidden(req, tableId, row.values) } : row);

export const getTable = handle(async (req) => {
  const exam = await assertExamVisible(req);
  return service.getTable(req.params.examId, viewOf(req), { examValues: exam.values });
});

export const createTable = handle(async (req) => {
  await assertExamVisible(req);
  assertTable(req, tableOf(req, true), 'configure');
  const view = viewOf(req, true);
  const result = await service.createTable(req.params.examId, req.user?.id, {
    presetId: req.body?.presetId,
    view,
  });
  emitExamTableEvent(req.params.examId, {
    kind: 'table:config',
    view,
    actorId: req.user?.id,
  });
  return result;
}, 201);

export const saveConfig = handle(async (req) => {
  await assertExamVisible(req);
  assertTable(req, tableOf(req, true), 'configure');
  const view = viewOf(req, true);
  const result = await service.saveConfig(req.params.examId, { ...req.body, view });
  emitExamTableEvent(req.params.examId, {
    kind: 'table:config',
    view,
    actorId: req.user?.id,
  });
  return result;
});

export const listRows = async (req, res, next) => {
  try {
    const exam = await assertExamVisible(req);
    const tableId = tableOf(req);
    assertTable(req, tableId, 'view');
    // Slim keep-keys change with Unique-import features; never reuse a stale 304 body.
    res.set('Cache-Control', 'no-store');
    const page = req.query?.page;
    const limit = req.query?.limit;
    const all =
      req.query?.all === true ||
      req.query?.all === 1 ||
      req.query?.all === '1' ||
      String(req.query?.all || '').toLowerCase() === 'true';
    const search = typeof req.query?.search === 'string' ? req.query.search : '';
    const searchKeysRaw = req.query?.searchKeys;
    const searchKeys = Array.isArray(searchKeysRaw)
      ? searchKeysRaw.map(String)
      : typeof searchKeysRaw === 'string' && searchKeysRaw
        ? String(searchKeysRaw)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    let filters;
    const filtersRaw = req.query?.filters;
    if (typeof filtersRaw === 'string' && filtersRaw.trim()) {
      try {
        const parsed = JSON.parse(filtersRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) filters = parsed;
      } catch {
        filters = undefined;
      }
    } else if (filtersRaw && typeof filtersRaw === 'object' && !Array.isArray(filtersRaw)) {
      filters = filtersRaw;
    }
    // `all` is for Unique import rollups that must see every center (not capped at page size 500).
    // `view` scopes Exam Day rows vs shared center rows.
    const includeHidden =
      req.query?.includeHidden === true ||
      req.query?.includeHidden === 1 ||
      req.query?.includeHidden === '1' ||
      String(req.query?.includeHidden || '').toLowerCase() === 'true';
    const slimForView =
      typeof req.query?.slimForView === 'string' ? String(req.query.slimForView).trim() : '';
    const focusDateId =
      typeof req.query?.focusDateId === 'string' ? String(req.query.focusDateId).trim() : '';
    const view = viewOf(req);
    const baseOpts = {
      search,
      searchKeys,
      filters,
      view,
      examValues: exam.values,
      ...(includeHidden ? { includeHidden: true } : {}),
      ...(slimForView ? { slimForView } : {}),
      ...(focusDateId ? { focusDateId } : {}),
    };
    const defs = await service.listAllFields(req.params.examId).catch(() => []);
    // Rollup views (Unique-import) build their own list; keep their existing paging.
    const rollupView = supportsServerUniqueRollup(view) || supportsServerUniqueRollup(slimForView);
    if (!all && !rollupView && needsVisibilityFilter(req, tableId, defs)) {
      // Filter first, then page: totals and page count reflect only this user's rows.
      const full = await service.listRows(req.params.examId, { ...baseOpts, all: true });
      const aclFields = full?.fields || defs;
      const visible = (full?.rows || []).filter((row) =>
        rowVisible(req, tableId, ruleValues(req, row), aclFields),
      );
      const pageNum = Math.max(1, Number.parseInt(page, 10) || 1);
      const limitNum = Math.min(
        MAX_ROW_PAGE_SIZE,
        Math.max(1, Number.parseInt(limit, 10) || DEFAULT_ROW_PAGE_SIZE),
      );
      const total = visible.length;
      const start = (pageNum - 1) * limitNum;
      return successResponse(res, {
        rows: visible.slice(start, start + limitNum).map((row) => forClient(req, row, tableId)),
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.max(1, Math.ceil(total / limitNum) || 1),
      });
    }
    const result = await service.listRows(req.params.examId, {
      page,
      limit,
      ...baseOpts,
      ...(all ? { all: true } : {}),
    });
    const { fields: allFields = [], ...pageResult } = result || {};
    const rows = (pageResult.rows || [])
      .filter((row) => rowVisible(req, tableId, ruleValues(req, row), allFields))
      .map((row) => forClient(req, row, tableId));
    // When searching, total is already the match count. Otherwise keep DB total for pagination.
    // Do not leak internal `fields` used only for ACL.
    return successResponse(res, { ...pageResult, rows });
  } catch (error) {
    next(error);
  }
};

export const createRow = handle(async (req) => {
  await assertExamVisible(req);
  const tableId = tableOf(req, true);
  assertTable(req, tableId, 'create');
  const view = viewOf(req, true);
  const { fields } = await service.getTable(req.params.examId, view);
  const values = writableValues(req, tableId, req.body?.values, autoFillKeys(fields));
  assertRowVisible(req, tableId, { ...values, __exam_id: req.params.examId }, fields);
  const created = forClient(
    req,
    await service.createRow(req.params.examId, { ...req.body, values, view }, req.user?.id),
    tableId,
  );
  emitExamTableEvent(req.params.examId, {
    kind: 'row:created',
    view,
    rowId: created?.id,
    actorId: req.user?.id,
  });
  return created;
}, 201);

export const createRows = handle(async (req) => {
  await assertExamVisible(req);
  const tableId = tableOf(req, true);
  assertTable(req, tableId, 'create');
  const view = viewOf(req, true);
  const { fields } = await service.getTable(req.params.examId, view);
  const autoKeys = autoFillKeys(fields);
  const list = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const rows = [];
  const denied = [];
  list.forEach((raw, index) => {
    try {
      const values = writableValues(req, tableId, raw, autoKeys);
      assertRowVisible(req, tableId, { ...values, __exam_id: req.params.examId }, fields);
      rows.push({ index, values });
    } catch (err) {
      denied.push({ index, message: err?.message || 'Not allowed' });
    }
  });
  const result = await service.createRows(
    req.params.examId,
    { rows: rows.map((r) => r.values), view },
    req.user?.id,
  );
  // Map failures back to original indexes.
  const failures = [
    ...denied,
    ...result.failures.map((f) => ({ index: rows[f.index]?.index ?? f.index, message: f.message })),
  ].sort((a, b) => a.index - b.index);
  if (result.created?.length) {
    emitExamTableEvent(req.params.examId, {
      kind: 'rows:changed',
      view,
      actorId: req.user?.id,
    });
  }
  return { created: result.created, failures };
}, 201);

export const updateRow = handle(async (req) => {
  await assertExamVisible(req);
  const tableId = tableOf(req, true);
  assertTable(req, tableId, 'edit');
  const view = viewOf(req, true);
  const { fields } = await service.getTable(req.params.examId, view);
  const existing = await service.getRow(req.params.examId, req.params.rowId);
  assertRowVisible(req, tableId, ruleValues(req, existing), fields);
  const values = req.body?.values;
  assertWritable(req, tableId, values, existing.values);
  assertRowVisible(req, tableId, { ...ruleValues(req, existing), ...(values || {}) }, fields);
  const saved = await service.updateRow(
    req.params.examId,
    req.params.rowId,
    { ...req.body, view },
    req.user?.id,
  );
  void broadcastRowUpdated({
    examId: req.params.examId,
    view,
    tableId,
    row: saved,
    fields,
    actorId: req.user?.id,
  });
  return forClient(req, saved, tableId);
});

/** Mass Edit: patch many rows (by ids), by search/filters, or every row in the exam table. */
export const bulkUpdateRows = handle(async (req) => {
  await assertExamVisible(req);
  const tableId = tableOf(req, true);
  assertTable(req, tableId, 'edit');
  const view = viewOf(req, true);
  const { fields } = await service.getTable(req.params.examId, view);
  const values = writableValues(req, tableId, req.body?.values, autoFillKeys(fields));
  assertWritable(req, tableId, values, {});
  const all = Boolean(req.body?.all);
  const filters = req.body?.filters && typeof req.body.filters === 'object' ? req.body.filters : undefined;
  const search = typeof req.body?.search === 'string' ? req.body.search : undefined;
  const searchKeys = Array.isArray(req.body?.searchKeys) ? req.body.searchKeys.map(String) : undefined;
  const useFilter = !all && (Boolean(String(search || '').trim()) || (filters && Object.keys(filters).length > 0));
  if (!all && !useFilter) {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const found = await service.getRowsByIds(req.params.examId, ids);
    found.forEach((row) => assertRowVisible(req, tableId, ruleValues(req, row), fields));
  }
  const result = await service.bulkUpdateRows(
    req.params.examId,
    { values, ids: req.body?.ids, all, filters, search, searchKeys, view },
    req.user?.id,
  );
  emitExamTableEvent(req.params.examId, {
    kind: 'rows:changed',
    view,
    actorId: req.user?.id,
  });
  return result;
});

/** Batch update multiple rows with individual value patches (used by Bulk Import / paste). */
export const bulkPatchRows = handle(async (req) => {
  await assertExamVisible(req);
  const tableId = tableOf(req, true);
  assertTable(req, tableId, 'edit');
  const view = viewOf(req, true);
  const patches = (Array.isArray(req.body?.patches) ? req.body.patches : []).filter((p) => p?.id);
  if (!patches.length) return { updated: 0 };

  // Same per-row checks as the single-row PATCH: row visible before and after, columns writable.
  const { fields } = await service.getTable(req.params.examId, view);
  const existingRows = await service.getRowsByIds(
    req.params.examId,
    patches.map((p) => String(p.id)),
  );
  const existingById = new Map((existingRows || []).map((row) => [String(row.id), row]));
  patches.forEach((patch) => {
    const existing = existingById.get(String(patch.id));
    if (!existing) return;
    assertRowVisible(req, tableId, ruleValues(req, existing), fields);
    assertWritable(req, tableId, patch.values, existing.values);
    assertRowVisible(req, tableId, { ...ruleValues(req, existing), ...(patch.values || {}) }, fields);
  });

  const result = await service.bulkPatchRows(req.params.examId, patches, req.user?.id, { view });
  // Row ids only (no values): clients refetch just when one of these rows is on their page.
  emitExamTableEvent(req.params.examId, {
    kind: 'rows:changed',
    view,
    rowIds: patches.map((p) => String(p.id)),
    actorId: req.user?.id,
  });
  return result;
});

/** Slim match-key index for CSV Update / Upsert (id + one column only). */
export const listMatchKeyIndex = handle(async (req) => {
  await assertExamVisible(req);
  assertTable(req, tableOf(req), 'view');
  const key = String(req.query?.key || req.query?.matchKey || '').trim();
  if (!key) return { key: '', rows: [] };
  const rows = await service.listMatchKeyIndex(req.params.examId, key, viewOf(req));
  return { key, rows };
});

/** Distinct value counts for set-filter dropdowns (DB facets, not the current page). */
export const listRowFacets = handle(async (req) => {
  await assertExamVisible(req);
  assertTable(req, tableOf(req), 'view');
  const keysRaw = req.query?.keys;
  const keys = Array.isArray(keysRaw)
    ? keysRaw.map(String)
    : typeof keysRaw === 'string' && keysRaw
      ? String(keysRaw)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
  const search = typeof req.query?.search === 'string' ? req.query.search : '';
  const searchKeysRaw = req.query?.searchKeys;
  const searchKeys = Array.isArray(searchKeysRaw)
    ? searchKeysRaw.map(String)
    : typeof searchKeysRaw === 'string' && searchKeysRaw
      ? String(searchKeysRaw)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
  let filters;
  const filtersRaw = req.query?.filters;
  if (typeof filtersRaw === 'string' && filtersRaw.trim()) {
    try {
      const parsed = JSON.parse(filtersRaw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) filters = parsed;
    } catch {
      filters = undefined;
    }
  } else if (filtersRaw && typeof filtersRaw === 'object' && !Array.isArray(filtersRaw)) {
    filters = filtersRaw;
  }
  return service.listRowFacets(req.params.examId, {
    keys,
    search,
    searchKeys,
    filters,
    view: viewOf(req),
  });
});

export const deleteRows = handle(async (req) => {
  await assertExamVisible(req);
  const view = req.body?.view || req.query?.view;
  const tableId = examViewTableId(view);
  assertTable(req, tableId, 'delete');
  // Full-table wipe — table delete permission is enough (no per-row ACL fetch of 15k ids).
  if (req.body?.all) {
    const result = await service.deleteRowsByScope(req.params.examId, {
      all: true,
      view: req.body.view,
    });
    emitExamTableEvent(req.params.examId, {
      kind: 'rows:deleted',
      view,
      all: true,
      actorId: req.user?.id,
    });
    return result;
  }
  const allFields = await service.listAllFields(req.params.examId).catch(() => []);
  const ids = req.body?.ids ?? req.params.rowId;
  const idList = Array.isArray(ids) ? ids : [ids];
  const found = await service.getRowsByIds(req.params.examId, idList);
  found.forEach((row) => assertRowVisible(req, tableId, ruleValues(req, row), allFields));
  const result = await service.deleteRows(req.params.examId, ids);
  emitExamTableEvent(req.params.examId, {
    kind: 'rows:deleted',
    view,
    ids: idList.map(String),
    all: false,
    actorId: req.user?.id,
  });
  return result;
});

/** Expand / soft-hide Op/Guard Calling rows from Center list (preset callingExpand). */
export const syncCallingRows = handle(async (req) => {
  await assertExamVisible(req);
  assertTable(req, examViewTableId('operator-guard-calling'), 'create');
  const result = await service.syncCallingRows(req.params.examId, req.user?.id, {
    centerOffset: req.body?.centerOffset,
    centerLimit: req.body?.centerLimit,
  });
  emitExamTableEvent(req.params.examId, {
    kind: 'rows:changed',
    view: 'operator-guard-calling',
    actorId: req.user?.id,
  });
  return result;
});
