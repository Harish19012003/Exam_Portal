import { successResponse } from '../../../core/response.js';
import { deviceMasterTableId, isDeviceMasterViewKey } from '@exam-view/shared';
import * as deviceService from './device.service.js';
import * as fieldsService from './device-fields.service.js';
import * as apiService from './device-api.service.js';
import { listDeviceTabRows, deleteDeviceTabRows } from './device-tab-import.service.js';
import {
  listDeviceTabFacets,
  listDeviceTabPage,
  listParamFacets,
  listParamRows,
} from './device-list.service.js';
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
import { ERROR_CODES } from '@exam-view/shared';

const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    return successResponse(res, await fn(req), status);
  } catch (error) {
    next(error);
  }
};

const TABLE = 'devices';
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

const wantsPagedList = (req) =>
  req.query?.page != null || req.query?.limit != null || truthy(req.query?.all);

const listOptionsFromReq = (req) => ({
  page: req.query?.page,
  limit: req.query?.limit,
  search: typeof req.query?.search === 'string' ? req.query.search : '',
  filters: parseFilters(req.query?.filters),
  all: truthy(req.query?.all),
});

const seesAllRows = (req, tableId) => {
  const tableAccess = req.access?.tables?.[tableId];
  const canView = Boolean(req.access?.superAdmin || tableAccess?.actions?.view);
  return (
    canView &&
    !(tableAccess?.rowScopes && tableAccess.rowScopes.length) &&
    !(tableAccess?.denyRowScopes && tableAccess.denyRowScopes.length)
  );
};

const autoKeys = async () => {
  try {
    return autoFillKeys((await fieldsService.getConfig())?.fields);
  } catch {
    return [];
  }
};

const loadVisible = async (req, id) => {
  const row = await deviceService.getDeviceById(id);
  assertRowVisible(req, TABLE, ruleValues(row));
  return row;
};

/** Config stays global; Param rows are scoped per bio exam. */
export const listDevices = handle(async (req) => {
  assertTable(req, TABLE, 'view');
  const examId = examIdFromReq(req);
  if (wantsPagedList(req)) {
    const result = await listParamRows(examId, listOptionsFromReq(req), {
      visible: (row) => rowVisible(req, TABLE, ruleValues(row)),
      seesAllRows: seesAllRows(req, TABLE),
    });
    return {
      ...result,
      rows: (result.rows || []).map((row) => forClient(req, row)),
    };
  }
  const rows = await deviceService.getAllDevices(examId);
  return rows.filter((row) => rowVisible(req, TABLE, ruleValues(row))).map((row) => forClient(req, row));
});

export const listDeviceFacets = handle(async (req) => {
  assertTable(req, TABLE, 'view');
  const result = await listParamFacets(
    examIdFromReq(req),
    {
      keys: parseKeys(req.query?.keys),
      search: typeof req.query?.search === 'string' ? req.query.search : '',
      filters: parseFilters(req.query?.filters),
    },
    { visible: (row) => rowVisible(req, TABLE, ruleValues(row)) },
  );
  const facets = {};
  Object.entries(result.facets || {}).forEach(([key, counts]) => {
    const visible = stripHidden(req, TABLE, { [key]: 1 });
    if (Object.prototype.hasOwnProperty.call(visible, key)) facets[key] = counts;
  });
  return { facets };
});

export const getDevice = handle(async (req) => {
  assertTable(req, TABLE, 'view');
  return forClient(req, await loadVisible(req, req.params.id));
});

export const createDevice = handle(async (req) => {
  assertTable(req, TABLE, 'create');
  const examId = examIdFromReq(req);
  const values = writableValues(req, TABLE, req.body?.values ?? {}, await autoKeys());
  assertRowVisible(req, TABLE, values);
  return forClient(req, await deviceService.createDevice(values, examId));
}, 201);

export const bulkPatchDevices = handle(async (req) => {
  assertTable(req, TABLE, 'edit');
  const patches = Array.isArray(req.body?.patches) ? req.body.patches : [];
  const examId = examIdFromReq(req);
  const existing = await deviceService.getDevicesByIds(patches.map((patch) => patch?.id));
  const byId = new Map(existing.map((row) => [String(row.id), row]));
  const keys = await autoKeys();
  const prepared = patches.map((patch) => {
    const row = byId.get(String(patch?.id || ''));
    if (!row) throw new AppError('Device not found', 404, ERROR_CODES.NOT_FOUND);
    assertRowVisible(req, TABLE, ruleValues(row));
    const values = writableValues(req, TABLE, patch?.values ?? {}, keys);
    const previous = splitRow(row).values;
    assertWritable(req, TABLE, values, previous);
    assertRowVisible(req, TABLE, { ...ruleValues(row), ...values });
    return { id: String(row.id), values };
  });
  return deviceService.bulkPatchDevices(prepared, examId);
});

export const updateDevice = handle(async (req) => {
  assertTable(req, TABLE, 'edit');
  const existing = await loadVisible(req, req.params.id);
  const values = req.body?.values ?? {};
  const previous = splitRow(existing).values;
  assertWritable(req, TABLE, values, previous);
  assertRowVisible(req, TABLE, { ...ruleValues(existing), ...values });
  return forClient(req, await deviceService.updateDevice(req.params.id, values, req.body?.version));
});

export const deleteDevices = handle(async (req) => {
  assertTable(req, TABLE, 'delete');
  const ids = req.body?.ids ?? req.params.id;
  for (const id of Array.isArray(ids) ? ids : [ids]) await loadVisible(req, id);
  return deviceService.deleteDevices(ids);
});

export const importDevices = handle(async (req) => {
  assertTable(req, TABLE, 'import');
  const examId = examIdFromReq(req);
  const rows = Array.isArray(req.body?.rows) ? req.body.rows : [];
  const keys = await autoKeys();
  const prepared = rows.map((row) => {
    const values = writableValues(req, TABLE, row, keys);
    assertRowVisible(req, TABLE, values);
    return values;
  });
  return deviceService.importDevices(prepared, examId);
}, 201);

export const getConfig = handle(async (req) => {
  assertTable(req, TABLE, 'view');
  return fieldsService.getConfig();
});

export const saveConfig = handle(async (req) => {
  assertTable(req, TABLE, 'configure');
  return fieldsService.saveConfig(req.body, req.user?.id);
});

/** External API sync replaces table data for one exam, so it needs the configure right. */
const configureOnly = (fn) => async (req) => {
  assertTable(req, TABLE, 'configure');
  return fn(req);
};

const viewFromReq = (req) =>
  String(req.query?.view || req.body?.view || 'devices').trim() || 'devices';

export const getApiConfig = handle(
  configureOnly((req) => apiService.getApiConfig(viewFromReq(req), examIdFromReq(req))),
);
export const revealApiSecret = handle(
  configureOnly((req) =>
    apiService.revealApiSecret(
      viewFromReq(req),
      String(req.query?.kind || req.body?.kind || 'property'),
      String(req.query?.name || req.body?.name || ''),
    ),
  ),
);
export const saveApiConfig = handle(
  configureOnly((req) => apiService.saveApiConfig(req.body, req.user?.id, viewFromReq(req))),
);
export const testApiConfig = handle(
  configureOnly((req) => apiService.testApiConfig(req.body, viewFromReq(req), examIdFromReq(req))),
);
export const syncFromApi = handle(
  configureOnly((req) =>
    apiService.syncFromApi(
      req.body?.confirmReplace === true,
      'manual',
      examIdFromReq(req),
      viewFromReq(req),
      req.body?.mode === 'replace' || req.body?.mode === 'append' ? req.body.mode : '',
    ),
  ),
);
export const loadShiftsFromToken = handle(
  configureOnly((req) =>
    apiService.loadShiftsFromToken(examIdFromReq(req), req.body?.confirmReplace === true),
  ),
);

const reportViewFromReq = (req) => {
  const key = String(req.params?.view || req.query?.view || req.body?.view || '').trim();
  if (!isDeviceMasterViewKey(key) || key === 'devices' || key === 'center-csr-matching') {
    throw new AppError('Unknown Device Master report tab.', 400, ERROR_CODES.VALIDATION_ERROR);
  }
  return key;
};

/** View report-tab data if the tab is allowed, or if the user can configure Param (same gate as Fetch). */
const assertReportTabAccess = (req, view, action = 'view') => {
  const tableId = deviceMasterTableId(view) || TABLE;
  try {
    assertTable(req, tableId, action);
  } catch {
    assertTable(req, TABLE, 'configure');
  }
};

export const getTabFields = handle(async (req) => {
  const view = reportViewFromReq(req);
  assertReportTabAccess(req, view, 'view');
  const fields = await apiService.getFieldsForView(view);
  return { view, fields };
});

const tabRowForClient = (req, view, row) => {
  const { system, values } = splitRow(row);
  const tableId = deviceMasterTableId(view) || TABLE;
  return { ...system, ...stripHidden(req, tableId, values) };
};

export const listTabRows = handle(async (req) => {
  const view = reportViewFromReq(req);
  assertReportTabAccess(req, view, 'view');
  const examId = examIdFromReq(req);
  const tableId = deviceMasterTableId(view) || TABLE;
  if (wantsPagedList(req)) {
    const result = await listDeviceTabPage(view, examId, listOptionsFromReq(req), {
      visible: (row) => rowVisible(req, tableId, ruleValues(row)),
      seesAllRows: seesAllRows(req, tableId),
    });
    return {
      ...result,
      rows: (result.rows || []).map((row) => tabRowForClient(req, view, row)),
    };
  }
  const rows = await listDeviceTabRows(view, examId);
  return rows
    .map((row) => tabRowForClient(req, view, row))
    .filter((row) => rowVisible(req, tableId, ruleValues(row)));
});

export const listTabFacets = handle(async (req) => {
  const view = reportViewFromReq(req);
  assertReportTabAccess(req, view, 'view');
  const tableId = deviceMasterTableId(view) || TABLE;
  const result = await listDeviceTabFacets(
    view,
    examIdFromReq(req),
    {
      keys: parseKeys(req.query?.keys),
      search: typeof req.query?.search === 'string' ? req.query.search : '',
      filters: parseFilters(req.query?.filters),
    },
    { visible: (row) => rowVisible(req, tableId, ruleValues(row)) },
  );
  const facets = {};
  Object.entries(result.facets || {}).forEach(([key, counts]) => {
    const visible = stripHidden(req, tableId, { [key]: 1 });
    if (Object.prototype.hasOwnProperty.call(visible, key)) facets[key] = counts;
  });
  return { facets };
});

export const deleteTabRows = handle(async (req) => {
  const view = reportViewFromReq(req);
  assertReportTabAccess(req, view, 'delete');
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
  if (!ids.length && req.params?.id) ids.push(String(req.params.id));
  const removed = await deleteDeviceTabRows(view, ids);
  return { success: true, removed: typeof removed === 'number' ? removed : ids.length };
});
