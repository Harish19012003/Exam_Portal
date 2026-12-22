import * as settingsRepository from './settings.repository.js';
import * as preferencesRepository from './preferences.repository.js';
import { syncFieldColumns, migrateLegacyJsonRows } from '../exams/exam.repository.js';
import { AppError } from '../../../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import {
  cachedExamTableConfig,
  invalidateExamTableConfigCache,
} from './exam-table-config.cache.js';
import { cachedTableLayout, invalidateTableLayoutCache } from './table-layout.cache.js';

export const EXAM_TABLE_CONFIG_KEY = 'exam_table_config';

const tableLayoutDefaultKey = (tableId) => `table_layout_default:${tableId}`;
const tableLayoutUserKey = (tableId) => `table:${tableId}`;
const tableViewsUserKey = (tableId) => `table_views:${tableId}`;

const parseJsonValue = (raw) => {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const MAX_KEY_LENGTH = 120;
const MAX_FORMAT_RULES = 100;
const MAX_FORMAT_BYTES = 60000;
/** Footer total types the table supports (client: AggregationType). */
const AGGREGATION_TYPES = new Set([
  'sum', 'avg', 'min', 'max', 'count', 'earliest', 'latest', 'range', 'countUnique',
  'empty', 'filled', 'percentEmpty', 'percentFilled', 'median', 'percentChecked',
]);

const normalizeTableLayout = (input) => {
  if (!input || typeof input !== 'object') return null;
  const layout = {};
  if (Array.isArray(input.columnOrder)) {
    layout.columnOrder = input.columnOrder.filter((k) => typeof k === 'string' && k);
  }
  if (input.columnVisibility && typeof input.columnVisibility === 'object') {
    layout.columnVisibility = { ...input.columnVisibility };
  }
  if (input.columnWidths && typeof input.columnWidths === 'object') {
    const widths = {};
    Object.entries(input.columnWidths).forEach(([key, value]) => {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) widths[key] = n;
    });
    layout.columnWidths = widths;
  }
  if (typeof input.density === 'string' && input.density) {
    layout.density = input.density;
  }
  // Rows-per-page footer control (shared with personal / org layout).
  {
    const pageSize = Number(input.pageSize);
    if (Number.isFinite(pageSize) && pageSize > 0 && pageSize <= 500) {
      layout.pageSize = Math.round(pageSize);
    }
  }
  // Footer totals that differ from the page's defaults. `null` means "removed". An empty object is kept:
  // it says "nothing differs", which is a real saved state.
  if (input.columnAggregations && typeof input.columnAggregations === 'object' && !Array.isArray(input.columnAggregations)) {
    const totals = {};
    Object.entries(input.columnAggregations).forEach(([key, value]) => {
      if (!key || key.length > MAX_KEY_LENGTH) return;
      if (value === null) {
        totals[key] = null;
      } else if (typeof value === 'string' && AGGREGATION_TYPES.has(value)) {
        totals[key] = value;
      }
    });
    layout.columnAggregations = totals;
  }
  // Highlight (conditional format) rules. Plain JSON objects only; the client validates their shape.
  if (Array.isArray(input.conditionalFormats)) {
    layout.conditionalFormats = input.conditionalFormats
      .filter((rule) => rule && typeof rule === 'object' && !Array.isArray(rule))
      .slice(0, MAX_FORMAT_RULES)
      .map((rule) => JSON.parse(JSON.stringify(rule)));
  }
  // Pinned columns: `{ key: 'left' | 'right' }`. An empty object is kept — it means "no pins".
  if (input.columnPinned && typeof input.columnPinned === 'object' && !Array.isArray(input.columnPinned)) {
    const pins = {};
    Object.entries(input.columnPinned).forEach(([key, value]) => {
      if (!key || key.length > MAX_KEY_LENGTH) return;
      if (value === 'left' || value === 'right') pins[key] = value;
    });
    layout.columnPinned = pins;
  }
  return Object.keys(layout).length ? layout : null;
};

/** Reject (instead of silently truncating) a save that is too large, so Save never lies. */
const assertLayoutWithinLimits = (payload) => {
  const rules = payload?.conditionalFormats;
  if (Array.isArray(rules) && (rules.length > MAX_FORMAT_RULES || JSON.stringify(rules).length > MAX_FORMAT_BYTES)) {
    throw new AppError(
      `Too many highlight rules to save (limit ${MAX_FORMAT_RULES}). Remove some and try again.`,
      400,
      ERROR_CODES.VALIDATION_ERROR,
    );
  }
};

const assertTableId = (tableId) => {
  if (!tableId || typeof tableId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(tableId)) {
    throw new AppError('Invalid table id', 400, ERROR_CODES.VALIDATION_ERROR);
  }
  return tableId;
};

/**
 * Resolve layout: org default only (shared for every user).
 * Per-user overrides are ignored so the whole portal sees one layout.
 * Redis/L1 cached — preset layout ids (e.g. exam_svc_bio-metric_center-list_v1), not per exam.
 */
export const getTableLayout = async (tableId, _userId) => {
  const id = assertTableId(tableId);
  return cachedTableLayout(id, async () => {
    const orgRow = await settingsRepository.getSetting(tableLayoutDefaultKey(id));
    const orgLayout = normalizeTableLayout(parseJsonValue(orgRow?.setting_value));

    if (orgLayout) {
      return {
        layout: orgLayout,
        source: 'org',
        hasUserOverride: false,
        hasOrgDefault: true,
        orgDefault: orgLayout,
      };
    }
    return {
      layout: null,
      source: 'none',
      hasUserOverride: false,
      hasOrgDefault: false,
      orgDefault: null,
    };
  });
};

export const saveUserTableLayout = async (tableId, userId, payload) => {
  const id = assertTableId(tableId);
  if (!userId) {
    throw new AppError('Authentication required', 401, ERROR_CODES.UNAUTHORIZED);
  }
  assertLayoutWithinLimits(payload);
  const layout = normalizeTableLayout(payload);
  if (!layout) {
    throw new AppError('Invalid table layout payload', 400, ERROR_CODES.VALIDATION_ERROR);
  }
  await preferencesRepository.upsertUserPreference(userId, tableLayoutUserKey(id), layout);
  return getTableLayout(id, userId);
};

export const clearUserTableLayout = async (tableId, userId) => {
  const id = assertTableId(tableId);
  if (!userId) {
    throw new AppError('Authentication required', 401, ERROR_CODES.UNAUTHORIZED);
  }
  await preferencesRepository.deleteUserPreference(userId, tableLayoutUserKey(id));
  return getTableLayout(id, userId);
};

export const saveOrgTableLayoutDefault = async (tableId, userId, payload) => {
  const id = assertTableId(tableId);
  assertLayoutWithinLimits(payload);
  const layout = normalizeTableLayout(payload);
  if (!layout) {
    throw new AppError('Invalid table layout payload', 400, ERROR_CODES.VALIDATION_ERROR);
  }
  await settingsRepository.upsertSetting(
    tableLayoutDefaultKey(id),
    layout,
    `Org default table layout for ${id}`,
    userId,
  );
  await invalidateTableLayoutCache();
  return getTableLayout(id, userId);
};

const normalizeSavedViews = (input) => {
  const list = Array.isArray(input) ? input : [];
  return list
    .filter((v) => v && typeof v === 'object' && typeof v.id === 'string' && typeof v.name === 'string' && v.name.trim())
    .slice(0, 30)
    .map((v) => ({
      id: String(v.id).slice(0, 80),
      name: String(v.name).trim().slice(0, 80),
      columnOrder: Array.isArray(v.columnOrder) ? v.columnOrder.map(String).slice(0, 300) : [],
      columnVisibility: v.columnVisibility && typeof v.columnVisibility === 'object' ? v.columnVisibility : {},
      columnWidths: v.columnWidths && typeof v.columnWidths === 'object' ? v.columnWidths : {},
      filters: v.filters && typeof v.filters === 'object' ? v.filters : {},
      sort: Array.isArray(v.sort) ? v.sort.slice(0, 10) : [],
    }));
};

export const getUserTableViews = async (tableId, userId) => {
  const id = assertTableId(tableId);
  if (!userId) return [];
  const row = await preferencesRepository.getUserPreference(userId, tableViewsUserKey(id));
  const raw = parseJsonValue(row?.pref_value);
  return normalizeSavedViews(raw);
};

export const saveUserTableViews = async (tableId, userId, payload) => {
  const id = assertTableId(tableId);
  if (!userId) {
    throw new AppError('Authentication required', 401, ERROR_CODES.UNAUTHORIZED);
  }
  const views = normalizeSavedViews(Array.isArray(payload) ? payload : payload?.views);
  await preferencesRepository.upsertUserPreference(userId, tableViewsUserKey(id), views);
  return views;
};

const DEFAULT_EXAM_TABLE_FEATURES = {
  enableSearch: true,
  enableRefresh: true,
  enableExport: true,
  enableImport: true,
  enableFullScreen: true,
  enableDensity: true,
  enableQuickFilters: false,
  enableSummaryChips: false,
  enableActionsColumn: true,
  enableRowSelection: true,
  enableBulkActions: true,
  enableRowClickSelect: false,
  enableCellEditing: true,
  enableFooter: false,
  enableSavedViews: false,
  enableAddColumn: false,
  enableAddRow: false,
  enableSubRows: false,
  enableSettings: false,
  enableOpenDetail: true,
  summaryChips: [],
  quickFilterFieldKeys: [],
  rowActions: {
    showOnHover: false,
    showEdit: true,
    showDelete: true,
    showExplore: true,
    showDuplicate: false,
    width: 168,
  },
};

export const getDefaultExamTableConfig = () => ({
  version: 1,
  fields: [],
  features: { ...DEFAULT_EXAM_TABLE_FEATURES, summaryChips: [], quickFilterFieldKeys: [] },
});

const parseSettingValue = (raw) => {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const normalizeExamTableConfig = (input) => {
  const base = getDefaultExamTableConfig();
  if (!input || typeof input !== 'object') return base;

  const featuresIn = input.features && typeof input.features === 'object' ? input.features : {};
  const features = {
    ...base.features,
    ...featuresIn,
    summaryChips: Array.isArray(featuresIn.summaryChips)
      ? featuresIn.summaryChips
      : Array.isArray(input.summaryChips)
        ? input.summaryChips
        : [],
    quickFilterFieldKeys: Array.isArray(featuresIn.quickFilterFieldKeys)
      ? featuresIn.quickFilterFieldKeys
      : Array.isArray(input.quickFilterFieldKeys)
        ? input.quickFilterFieldKeys
        : [],
    rowActions: {
      ...base.features.rowActions,
      ...(featuresIn.rowActions && typeof featuresIn.rowActions === 'object'
        ? featuresIn.rowActions
        : {}),
    },
  };

  // Schema/construction tools stay admin-only — never expose as shared defaults for everyone
  features.enableAddColumn = false;
  features.enableAddRow = false;
  features.enableSubRows = false;

  return {
    version: 1,
    fields: Array.isArray(input.fields) ? input.fields : [],
    features,
  };
};

const loadExamTableConfigFromDb = async () => {
  const row = await settingsRepository.getSetting(EXAM_TABLE_CONFIG_KEY);
  if (!row) {
    return {
      ...getDefaultExamTableConfig(),
      updatedAt: null,
      updatedBy: null,
    };
  }
  const parsed = normalizeExamTableConfig(parseSettingValue(row.setting_value));
  return {
    ...parsed,
    updatedAt: row.updated_at || null,
    updatedBy: row.updated_by || null,
  };
};

/** Shared schema + schedule roles — Redis/L1 cached (Explore gate + settings UI). */
export const getExamTableConfig = async () => cachedExamTableConfig(loadExamTableConfigFromDb);

export const saveExamTableConfig = async (payload, userId) => {
  const normalized = normalizeExamTableConfig(payload);
  const row = await settingsRepository.upsertSetting(
    EXAM_TABLE_CONFIG_KEY,
    normalized,
    'Shared Exam management table schema + Feature Builder config',
    userId,
  );

  // Field key → real SQL column on exams (config stays JSON; row data is columnar)
  try {
    await syncFieldColumns(normalized.fields);
    await migrateLegacyJsonRows(normalized.fields);
  } catch {
    // Table may be mid-migrate; create/list will retry sync
  }

  await invalidateExamTableConfigCache();

  return {
    ...normalized,
    updatedAt: row?.updated_at || new Date().toISOString(),
    updatedBy: row?.updated_by || userId || null,
  };
};
