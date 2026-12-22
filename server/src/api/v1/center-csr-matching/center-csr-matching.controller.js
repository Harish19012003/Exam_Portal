import { successResponse } from '../../../core/response.js';
import * as rowService from './center-csr-matching.service.js';
import * as fieldsService from './center-csr-matching-fields.service.js';
import { listCenterCsrFacets, listCenterCsrRows, invalidateCenterCsrListCache } from './center-csr-list.service.js';
import {
  assertTable,
  assertRowVisible,
  assertWritable,
  autoFillKeys,
  rowVisible,
  stripHidden,
  writableValues,
} from '../../../core/access.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES, assigneeFieldKeys, seesAllTaggedRows } from '@exam-view/shared';

const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    return successResponse(res, await fn(req), status);
  } catch (error) {
    next(error);
  }
};

const TABLE = 'center_csr_matching';
const SYSTEM_KEYS = new Set(['id', 'version', 'created_at', 'updated_at', 'exam_id']);

const splitRow = (row) => {
  const system = {};
  const values = {};
  Object.entries(row || {}).forEach(([key, val]) => {
    if (SYSTEM_KEYS.has(key)) system[key] = val;
    else values[key] = val;
  });
  return { system, values };
};

const ruleValues = (row) => ({ ...splitRow(row).values, __id: row?.id });

const forClient = (req, row) => {
  const { system, values } = splitRow(row);
  return { ...system, ...stripHidden(req, TABLE, values) };
};

const examIdFromReq = (req) =>
  String(req.query?.examId || req.body?.examId || req.body?.exam_id || '').trim();

const truthy = (value) => value === true || value === 1 || value === '1' || value === 'true';

const parseFilters = (raw) => {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    return undefined;
  }
  return undefined;
};

const parseKeys = (raw) => {
  if (Array.isArray(raw)) return raw.map(String).map((s) => s.trim()).filter(Boolean);
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
};

const autoKeys = async () => {
  try {
    return autoFillKeys((await fieldsService.getConfig())?.fields);
  } catch {
    return [];
  }
};

const loadVisible = async (req, id) => {
  const [row, fields] = await Promise.all([rowService.getRowById(id), fieldsService.getCustomFields()]);
  assertRowVisible(req, TABLE, ruleValues(row), fields);
  return row;
};

/** Rows are scoped per bio exam; field config stays global. */
export const listRows = handle(async (req) => {
  assertTable(req, TABLE, 'view');
  const examId = examIdFromReq(req);
  const fields = await fieldsService.getCustomFields();
  const tableAccess = req.access?.tables?.[TABLE];
  const hasAssigneeRestriction = !seesAllTaggedRows(req.access, TABLE) && assigneeFieldKeys(fields).length > 0;
  const seesAllRows =
    !hasAssigneeRestriction &&
    !(tableAccess?.rowScopes && tableAccess.rowScopes.length) &&
    !(tableAccess?.denyRowScopes && tableAccess.denyRowScopes.length);
  const result = await listCenterCsrRows(
    examId,
    {
      page: req.query?.page,
      limit: req.query?.limit,
      search: typeof req.query?.search === 'string' ? req.query.search : '',
      filters: parseFilters(req.query?.filters),
      all: truthy(req.query?.all),
      stored: truthy(req.query?.stored),
    },
    {
      visible: (row) => rowVisible(req, TABLE, ruleValues(row), fields),
      seesAllRows,
    },
  );
  return {
    ...result,
    rows: (result.rows || []).map((row) => forClient(req, row)),
  };
});

export const listFacets = handle(async (req) => {
  assertTable(req, TABLE, 'view');
  const fields = await fieldsService.getCustomFields();
  const tableAccess = req.access?.tables?.[TABLE];
  const hasAssigneeRestriction = !seesAllTaggedRows(req.access, TABLE) && assigneeFieldKeys(fields).length > 0;
  const seesAllRows =
    !hasAssigneeRestriction &&
    !(tableAccess?.rowScopes && tableAccess.rowScopes.length) &&
    !(tableAccess?.denyRowScopes && tableAccess.denyRowScopes.length);
  return listCenterCsrFacets(
    examIdFromReq(req),
    {
      keys: parseKeys(req.query?.keys),
      search: typeof req.query?.search === 'string' ? req.query.search : '',
      filters: parseFilters(req.query?.filters),
    },
    {
      visible: (row) => rowVisible(req, TABLE, ruleValues(row), fields),
      seesAllRows,
    },
  );
});

export const getRow = handle(async (req) => {
  assertTable(req, TABLE, 'view');
  return forClient(req, await loadVisible(req, req.params.id));
});

export const createRow = handle(async (req) => {
  assertTable(req, TABLE, 'create');
  const examId = examIdFromReq(req);
  const values = writableValues(req, TABLE, req.body?.values ?? {}, await autoKeys());
  assertRowVisible(req, TABLE, values);
  return forClient(req, await rowService.createRow(values, examId));
}, 201);

export const bulkPatchRows = handle(async (req) => {
  assertTable(req, TABLE, 'edit');
  const patches = Array.isArray(req.body?.patches) ? req.body.patches : [];
  const examId = examIdFromReq(req);
  const existing = await rowService.getRowsByIds(patches.map((patch) => patch?.id));
  const byId = new Map(existing.map((row) => [String(row.id), row]));
  const keys = await autoKeys();
  const prepared = patches.map((patch) => {
    const row = byId.get(String(patch?.id || ''));
    if (!row) throw new AppError('Center-CSR-Matching row not found', 404, ERROR_CODES.NOT_FOUND);
    assertRowVisible(req, TABLE, ruleValues(row));
    const values = writableValues(req, TABLE, patch?.values ?? {}, keys);
    const previous = splitRow(row).values;
    assertWritable(req, TABLE, values, previous);
    assertRowVisible(req, TABLE, { ...ruleValues(row), ...values });
    return { id: String(row.id), values };
  });
  return rowService.bulkPatchRows(prepared, examId);
});

export const updateRow = handle(async (req) => {
  assertTable(req, TABLE, 'edit');
  const existing = await loadVisible(req, req.params.id);
  const values = req.body?.values ?? {};
  const previous = splitRow(existing).values;
  assertWritable(req, TABLE, values, previous);
  assertRowVisible(req, TABLE, { ...ruleValues(existing), ...values });
  return forClient(req, await rowService.updateRow(req.params.id, values, req.body?.version));
});

export const deleteRows = handle(async (req) => {
  assertTable(req, TABLE, 'delete');
  if (req.body?.all) {
    const examId = examIdFromReq(req);
    return rowService.deleteAllForExam(examId);
  }
  const ids = req.body?.ids ?? req.params.id;
  const list = Array.isArray(ids) ? ids : [ids];
  // Single / small deletes: enforce row visibility. Large bulk must not
  // load+enrich every row (that timed out at ~3k ids and left the UI empty
  // while Mongo still had the data).
  if (list.length === 1) {
    await loadVisible(req, list[0]);
  } else if (list.length > 1 && list.length <= 40) {
    for (const id of list) await loadVisible(req, id);
  }
  return rowService.deleteRows(ids);
});

export const importRows = handle(async (req) => {
  assertTable(req, TABLE, 'import');
  const examId = examIdFromReq(req);
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const keys = await autoKeys();
  const prepared = rows.map((row) => {
    const values = writableValues(req, TABLE, row, keys);
    assertRowVisible(req, TABLE, values);
    return values;
  });
  return rowService.importRows(prepared, examId);
}, 201);

export const getConfig = handle(async (req) => {
  assertTable(req, TABLE, 'view');
  return fieldsService.getConfig();
});

export const saveConfig = handle(async (req) => {
  assertTable(req, TABLE, 'configure');
  const saved = await fieldsService.saveConfig(req.body, req.user?.id);
  invalidateCenterCsrListCache();
  return saved;
});
