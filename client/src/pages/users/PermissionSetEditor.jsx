import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Globe,
  Lock,
  LockOpen,
  Pencil,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  ROW_RULE_OPS,
  ROW_RULE_SYSTEM_FIELDS,
  SCOPE_ACTION_IDS,
  TABLE_ACTIONS,
  DEVICE_MASTER_VIEWS,
  supportsTagRowFilter,
} from '@exam-view/shared';
import { apiClient } from '../../api/client';
import { ActionsBlock, RowsBlock } from './PermissionSetDetails';
import { PERMISSION_PAGES, tableActions, tableEntry } from './permissionPages';
import './PermissionSetEditor.css';
import './PermissionSetLayout.css';

const PAGE_LIST = PERMISSION_PAGES;
const GROUP_HIDDEN_PAGE_IDS = new Set(['settings', 'users']);

const parentGroupId = (item) => {
  if (!item?.depth) return null;
  return item.page === 'device_master' ? 'device_master' : 'exams';
};

const isGroupParent = (item) => item?.id === 'exams' || item?.id === 'device_master';

const COPY = {
  group: {
    rights: 'Rights',
    hint: 'View opens the page. Update allows changes.',
    columnsTitle: 'Columns',
    columnsHint: 'Auto follows the access level above. Pick Hidden or View only to protect a column.',
    rowsTitle: 'Which rows they see',
    rowsEmpty: 'No row rules. Add a rule to limit rows (e.g. only their state or service).',
    rowsLead: 'Only show rows where',
    actionsTitle: 'Exactly what they can do',
    columnChoices: [
      { id: '', label: 'Auto' },
      { id: 'hidden', label: 'Hidden', icon: EyeOff },
      { id: 'view', label: 'View', icon: Eye },
      { id: 'edit', label: 'Edit', icon: Pencil },
    ],
  },
  grant: {
    rights: 'Extra rights',
    hint: 'These rights are added on top of the person\'s groups.',
    columnsTitle: 'Extra column access',
    columnsHint: 'Raise a column for this person only. Their groups still decide the rest.',
    rowsTitle: 'Extra rows',
    rowsEmpty: 'No extra rows. Add a rule to also show rows their groups hide.',
    rowsLead: 'Also show rows where',
    actionsTitle: 'Extra actions',
    columnChoices: [
      { id: '', label: 'No change' },
      { id: 'view', label: 'View', icon: Eye },
      { id: 'edit', label: 'Edit', icon: Pencil },
    ],
  },
  deny: {
    rights: 'Blocked',
    hint: 'Checked rights are taken away, whatever the groups allow.',
    columnsTitle: 'Restrict columns',
    columnsHint: 'Caps a column for this person, whatever their groups allow.',
    rowsTitle: 'Hide rows',
    rowsEmpty: 'Nothing hidden. Add a rule to hide specific rows from this person.',
    rowsLead: 'Hide rows where',
    actionsTitle: 'Blocked actions',
    columnChoices: [
      { id: '', label: 'No change' },
      { id: 'view', label: 'View only', icon: Eye },
      { id: 'hidden', label: 'Hidden', icon: EyeOff },
    ],
  },
};

const ALL_ACTIONS = TABLE_ACTIONS.map((a) => a.id).filter((id) => !SCOPE_ACTION_IDS.includes(id));
const UPDATE_ACTIONS = ALL_ACTIONS.filter((id) => id !== 'view');
const asActions = (ids) => Object.fromEntries(ids.map((id) => [id, true]));
const scopeActionsOf = (actions = {}) =>
  Object.fromEntries(SCOPE_ACTION_IDS.filter((id) => actions[id]).map((id) => [id, true]));

const unwrap = (res) => res?.data?.data ?? res?.data ?? null;

const optionValues = (options) =>
  (Array.isArray(options) ? options : [])
    .map((o) => (typeof o === 'string' ? o : o?.value ?? o?.label))
    .filter((v) => v !== undefined && v !== null && String(v).trim())
    .map(String);

const toColumns = (fields) =>
  (Array.isArray(fields) ? fields : [])
    .filter((f) => f && f.key)
    .map((f) => ({ key: f.key, label: f.label || f.key, options: optionValues(f.options) }));

const uniqueByKey = (cols) => {
  const seen = new Map();
  cols.forEach((c) => {
    if (!seen.has(c.key)) seen.set(c.key, c);
  });
  return [...seen.values()];
};

let catalogPromise = null;

const loadCatalog = () => {
  if (!catalogPromise) {
    const safe = (p) => p.then(unwrap).catch(() => null);
    const reportViews = DEVICE_MASTER_VIEWS.filter((view) => view.key !== 'devices' && view.key !== 'center-csr-matching');
    catalogPromise = Promise.all([
      safe(apiClient.get('/settings/exam-table-config')),
      safe(apiClient.get('/exam-presets')),
      safe(apiClient.get('/vendors/config')),
      safe(apiClient.get('/consignees/config')),
      safe(apiClient.get('/seq-views/config')),
      safe(apiClient.get('/locations/config')),
      safe(apiClient.get('/devices/config')),
      safe(apiClient.get('/center-csr-matching/config')),
      ...reportViews.map((view) => safe(apiClient.get(`/devices/tabs/${view.key}/fields`))),
    ]).then(([exams, presets, vendors, consignees, seqViews, locations, devices, centerCsr, ...reportFields]) => {
      const presetList = Array.isArray(presets) ? presets : [];
      const columnsForView = (view) =>
        uniqueByKey(
          presetList
            .filter((preset) => String(preset?.view || 'center-list') === view)
            .flatMap((preset) => toColumns(preset.fields)),
        );
      const catalog = {
        exams: toColumns(exams?.fields),
        exam_rows: columnsForView('center-list'),
        exam_bio_address: columnsForView('bio-address'),
        exam_op_guard_list: columnsForView('op-guard-list'),
        exam_mock_day: columnsForView('mock-day'),
        exam_tv_data: columnsForView('tv-data'),
        exam_calling: columnsForView('operator-guard-calling'),
        exam_exam_day: columnsForView('exam-day'),
        exam_map_view: columnsForView('map-view'),
        exam_ai_calling: columnsForView('ai-calling'),
        vendors: toColumns(vendors?.fields),
        consignees: toColumns(consignees?.fields),
        seq_views: toColumns(seqViews?.fields),
        locations: toColumns(locations?.fields),
        devices: toColumns(devices?.fields),
        center_csr_matching: toColumns(centerCsr?.fields),
      };
      reportViews.forEach((view, index) => {
        const tableId = view.collection?.startsWith('device_') ? view.collection : '';
        if (tableId) catalog[tableId] = toColumns(reportFields[index]?.fields || reportFields[index]);
      });
      return catalog;
    });
    catalogPromise.catch(() => {
      catalogPromise = null;
    });
  }
  return catalogPromise;
};

const SYSTEM_RULE_FIELDS = {
  exams: [{ key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Exam ID', options: [] }],
  exam_rows: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Center ID', options: [] },
  ],
  exam_bio_address: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Center ID', options: [] },
  ],
  exam_op_guard_list: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Center ID', options: [] },
  ],
  exam_mock_day: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Center ID', options: [] },
  ],
  exam_tv_data: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Center ID', options: [] },
  ],
  exam_calling: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Row ID', options: [] },
  ],
  exam_exam_day: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Center ID', options: [] },
  ],
  exam_map_view: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Center ID', options: [] },
  ],
  exam_ai_calling: [
    { key: ROW_RULE_SYSTEM_FIELDS.EXAM_ID, label: 'Exam ID', options: [] },
    { key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Center ID', options: [] },
  ],
  vendors: [{ key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Vendor ID', options: [] }],
  consignees: [{ key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Consignee ID', options: [] }],
  devices: [{ key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Device ID', options: [] }],
  center_csr_matching: [{ key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Row ID', options: [] }],
  seq_views: [{ key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Record ID', options: [] }],
  locations: [{ key: ROW_RULE_SYSTEM_FIELDS.ROW_ID, label: 'Location ID', options: [] }],
};

const defaultColumnLevel = (actions = {}) => (actions.edit ? 'edit' : actions.view ? 'view' : 'hidden');

const tableChecks = (actions = {}) => ({
  view: Boolean(actions.view),
  update: UPDATE_ACTIONS.some((id) => actions[id]),
});

const fieldLevel = (entry, key, mode) => {
  const stored = entry?.columns?.[key];
  if (mode === 'deny' || mode === 'grant') return stored || '';
  if (stored) return stored;
  if (Object.keys(entry?.columns || {}).length) return 'hidden';
  return defaultColumnLevel(entry?.actions);
};

const fieldChecks = (entry, key, mode) => {
  const level = fieldLevel(entry, key, mode);
  if (mode === 'deny') return { view: level === 'hidden', update: level === 'view' || level === 'hidden' };
  if (mode === 'grant') return { view: level === 'view' || level === 'edit', update: level === 'edit' };
  const table = tableChecks(entry?.actions);
  return {
    view: level === 'view' || level === 'edit',
    update: table.update && level === 'edit',
  };
};

const columnHeaderChecks = (entry, columns, mode) => {
  let viewOn = 0;
  let updateOn = 0;
  columns.forEach((column) => {
    const ticks = fieldChecks(entry, column.key, mode);
    if (ticks.view) viewOn += 1;
    if (ticks.update) updateOn += 1;
  });
  return {
    view: columns.length > 0 && viewOn === columns.length,
    viewPartial: viewOn > 0 && viewOn < columns.length,
    update: columns.length > 0 && updateOn === columns.length,
    updatePartial: updateOn > 0 && updateOn < columns.length,
  };
};

const navAccess = (item, set) => {
  if (item.kind === 'page') {
    return { checked: Boolean(set.pages?.[item.id]), partial: false };
  }
  return { checked: tableChecks(tableActions(set, item.tables[0].id)).view, partial: false };
};

const pageScore = (item, set, mode, catalog) => {
  if (item.kind === 'page') {
    const on = Boolean(set.pages?.[item.id]);
    return { on: on ? 1 : 0, total: 1 };
  }
  let on = 0;
  let total = 0;
  item.tables.forEach((table) => {
    const entry = tableEntry(set, table.id);
    (catalog?.[table.id] || []).forEach((column) => {
      const ticks = fieldChecks(entry, column.key, mode);
      total += 2;
      if (ticks.view) on += 1;
      if (ticks.update) on += 1;
    });
  });
  return { on, total };
};

const NavLock = ({ open, disabled, label, onToggle, deny = false }) => (
  <button
    type="button"
    aria-pressed={open}
    aria-label={label}
    disabled={disabled}
    className={`perm-nav-lock${open ? ' open' : ''}${deny ? ' deny' : ''}`}
    onClick={onToggle}
  >
    {open ? <LockOpen size={13} strokeWidth={1.75} aria-hidden="true" /> : <Lock size={13} strokeWidth={1.75} aria-hidden="true" />}
  </button>
);

const PermCheck = ({ checked, partial = false, disabled, label, onToggle }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={partial ? 'mixed' : checked}
    aria-label={label}
    disabled={disabled}
    className={`perm-check${checked ? ' on' : ''}${partial ? ' partial' : ''}`}
    onClick={onToggle}
  >
    {checked && !partial ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : null}
  </button>
);

/**
 * mode 'group' — what the group can do.
 * mode 'grant' — extra rights for one person, on top of their groups.
 * mode 'deny'  — rights taken away from one person, whatever their groups say.
 */
export const PermissionSetEditor = ({ value, onChange, mode = 'group', disabled = false, signedInIds = null }) => {
  const set = value || { pages: {}, tables: {} };
  const copy = COPY[mode] || COPY.group;
  const [catalog, setCatalog] = useState(null);
  const [query, setQuery] = useState('');
  const [fieldQuery, setFieldQuery] = useState('');
  const [selectedId, setSelectedId] = useState(PAGE_LIST[0].id);
  const [openTables, setOpenTables] = useState(() => new Set());
  const [collapsedGroups, setCollapsedGroups] = useState(() => new Set());

  useEffect(() => {
    let alive = true;
    loadCatalog().then((c) => alive && setCatalog(c));
    return () => {
      alive = false;
    };
  }, []);

  const availablePages = useMemo(
    () => (mode === 'group' ? PAGE_LIST.filter((item) => !GROUP_HIDDEN_PAGE_IDS.has(item.id)) : PAGE_LIST),
    [mode],
  );

  const shownPages = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = !q
      ? availablePages
      : availablePages.filter((item) => `${item.label} ${item.description || ''}`.toLowerCase().includes(q));
    if (q) return matched;
    return matched.filter((item) => {
      const parent = parentGroupId(item);
      return !parent || !collapsedGroups.has(parent);
    });
  }, [availablePages, query, collapsedGroups]);

  const toggleGroup = (id) =>
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selected = availablePages.find((item) => item.id === selectedId) || availablePages[0];

  const commit = (next) => onChange(next);

  const pageStillOpen = (next, page) =>
    PAGE_LIST.some((item) => item.page === page && item.kind === 'area' && item.tables.some((table) => next.tables[table.id]?.actions?.view));

  const syncAreaPage = (next, area) => {
    const has = (tid) => Boolean(next.tables[tid]?.actions?.view);
    const on = mode === 'deny' ? has(area.tables[0].id) : pageStillOpen(next, area.page);
    if (on) next.pages[area.page] = true;
    else if (mode !== 'deny') delete next.pages[area.page];
    if (area.alsoPage) {
      if (has(area.tables[0].id)) next.pages[area.alsoPage] = true;
      else if (mode !== 'deny') delete next.pages[area.alsoPage];
    }
  };

  const updateTable = (area, tid, fn) => {
    const next = { pages: { ...set.pages }, tables: { ...set.tables } };
    const current = next.tables[tid] || {};
    const t = {
      actions: { ...(current.actions || tableActions(next, tid)) },
      columns: { ...(current.columns || {}) },
      rows: { rules: [...(current.rows?.rules || [])] },
    };
    fn(t);
    next.tables[tid] = t;
    syncAreaPage(next, area);
    commit(next);
  };

  const toggleAction = (area, tid, action) =>
    updateTable(area, tid, (t) => {
      if (t.actions[action]) delete t.actions[action];
      else t.actions[action] = true;
      if (mode !== 'deny') {
        if (action === 'view' && !t.actions.view) t.actions = {};
        else if (t.actions[action]) t.actions.view = true;
      }
    });

  const rememberFieldLevels = (t, tableId) => {
    if (mode !== 'group') return;
    const fallback = defaultColumnLevel(t.actions);
    (catalog?.[tableId] || []).forEach((column) => {
      if (!t.columns[column.key]) t.columns[column.key] = fallback;
    });
  };

  const hideUnsetFields = (t, tableId) => {
    if (mode !== 'group' || Object.keys(t.columns || {}).length) return;
    (catalog?.[tableId] || []).forEach((column) => {
      t.columns[column.key] = 'hidden';
    });
  };

  const toggleView = (area, tableId) =>
    updateTable(area, tableId, (t) => {
      const checks = tableChecks(t.actions);
      if (mode === 'deny') {
        if (checks.view) delete t.actions.view;
        else t.actions = { ...(t.actions || {}), view: true };
        if (!Object.keys(t.actions).length) t.actions = {};
        return;
      }
      if (checks.view) {
        rememberFieldLevels(t, tableId);
        delete t.actions.view;
        if (!Object.keys(t.actions || {}).length) t.actions = {};
        return;
      }
      hideUnsetFields(t, tableId);
      t.actions = { ...(t.actions || {}), view: true };
    });

  const toggleFieldView = (area, tableId, key) =>
    updateTable(area, tableId, (t) => {
      const entry = { actions: t.actions, columns: t.columns };
      const checks = fieldChecks(entry, key, mode);
      if (mode === 'deny') {
        if (checks.view) delete t.columns[key];
        else t.columns[key] = 'hidden';
        return;
      }
      if (mode === 'grant') {
        if (checks.view) delete t.columns[key];
        else t.columns[key] = 'view';
        return;
      }
      if (checks.view) {
        t.columns[key] = 'hidden';
        return;
      }
      if (!t.actions.view) {
        hideUnsetFields(t, tableId);
        t.actions = { ...(t.actions || {}), view: true };
      }
      if (Object.keys(t.columns || {}).length) t.columns[key] = 'view';
      else if (tableChecks(t.actions).update) t.columns[key] = 'view';
      else delete t.columns[key];
    });

  const toggleAllFieldView = (area, tableId, columns) =>
    updateTable(area, tableId, (t) => {
      const entry = { actions: t.actions, columns: t.columns };
      const header = columnHeaderChecks(entry, columns, mode);
      const enable = !(header.view && !header.viewPartial);
      columns.forEach((column) => {
        if (mode === 'deny') {
          if (enable) t.columns[column.key] = 'hidden';
          else if (t.columns[column.key] === 'hidden') delete t.columns[column.key];
          return;
        }
        if (mode === 'grant') {
          if (enable) {
            if (t.columns[column.key] !== 'edit') t.columns[column.key] = 'view';
          } else delete t.columns[column.key];
          return;
        }
        if (!enable) {
          t.columns[column.key] = 'hidden';
          return;
        }
        if (!t.actions.view) {
          hideUnsetFields(t, tableId);
          t.actions = { ...(t.actions || {}), view: true };
        }
        if (t.columns[column.key] === 'hidden' || Object.keys(t.columns || {}).length) {
          if (t.columns[column.key] !== 'edit') t.columns[column.key] = 'view';
        } else if (tableChecks(t.actions).update) t.columns[column.key] = 'view';
      });
      if (mode === 'group' && !enable) t.actions = {};
    });

  const toggleAllFieldUpdate = (area, tableId, columns) =>
    updateTable(area, tableId, (t) => {
      const entry = { actions: t.actions, columns: t.columns };
      const header = columnHeaderChecks(entry, columns, mode);
      const enable = !(header.update && !header.updatePartial);
      columns.forEach((column) => {
        if (mode === 'deny') {
          if (enable) {
            if (t.columns[column.key] !== 'hidden') t.columns[column.key] = 'view';
          } else if (t.columns[column.key] === 'view') delete t.columns[column.key];
          return;
        }
        if (mode === 'grant') {
          if (enable) t.columns[column.key] = 'edit';
          else if (t.columns[column.key] === 'edit') t.columns[column.key] = 'view';
          return;
        }
        if (!enable) {
          if (t.columns[column.key] !== 'hidden') t.columns[column.key] = 'view';
          return;
        }
        t.columns[column.key] = 'edit';
      });
      if (mode !== 'group') return;
      if (enable) t.actions = { ...(t.actions || {}), view: true, create: true, edit: true };
      else if (t.actions.view) t.actions = { ...scopeActionsOf(t.actions), view: true };
    });

  const toggleFieldUpdate = (area, tableId, key) =>
    updateTable(area, tableId, (t) => {
      const entry = { actions: t.actions, columns: t.columns };
      const checks = fieldChecks(entry, key, mode);
      if (mode === 'deny') {
        if (checks.update && t.columns[key] !== 'hidden') delete t.columns[key];
        else if (t.columns[key] !== 'hidden') t.columns[key] = 'view';
        return;
      }
      if (mode === 'grant') {
        if (checks.update) t.columns[key] = 'view';
        else t.columns[key] = 'edit';
        return;
      }
      if (checks.update) {
        t.columns[key] = 'view';
        return;
      }
      if (!t.actions.view) hideUnsetFields(t, tableId);
      t.actions = { ...(t.actions || {}), view: true, create: true, edit: true };
      t.columns[key] = 'edit';
    });

  const togglePage = (id) => {
    const next = { pages: { ...set.pages }, tables: { ...set.tables } };
    if (next.pages[id]) delete next.pages[id];
    else next.pages[id] = true;
    commit(next);
  };

  const toggleNavAccess = (item) => {
    setSelectedId(item.id);
    setFieldQuery('');
    if (item.kind === 'page') {
      togglePage(item.id);
      return;
    }
    toggleView(item, item.tables[0].id);
  };

  const applyPage = (item, enable) => {
    const next = { pages: { ...set.pages }, tables: { ...set.tables } };
    if (item.kind === 'page') {
      if (enable) next.pages[item.id] = true;
      else delete next.pages[item.id];
      commit(next);
      return;
    }
    item.tables.forEach((table) => {
      if (!enable) {
        delete next.tables[table.id];
        return;
      }
      const current = next.tables[table.id] || {};
      next.tables[table.id] = {
        actions: { ...scopeActionsOf(current.actions), ...asActions(ALL_ACTIONS) },
        columns: mode === 'group' ? {} : { ...(current.columns || {}) },
        rows: { rules: [...(current.rows?.rules || [])] },
      };
    });
    if (enable) next.pages[item.page] = true;
    else if (!pageStillOpen(next, item.page)) delete next.pages[item.page];
    if (item.alsoPage) {
      if (enable) next.pages[item.alsoPage] = true;
      else delete next.pages[item.alsoPage];
    }
    commit(next);
  };

  const toggleOpen = (tid) =>
    setOpenTables((prev) => {
      const next = new Set(prev);
      if (next.has(tid)) next.delete(tid);
      else next.add(tid);
      return next;
    });

  const SelectedIcon = selected.icon;

  return (
    <div className={`perm-editor perm-editor--${mode} perm-shell`} aria-disabled={disabled}>
      <aside className="perm-nav" aria-label="Pages">
        <label className="perm-nav-search">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder="Search pages"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="perm-nav-list">
          {shownPages.length === 0 ? (
            <p className="perm-hint">No pages match.</p>
          ) : (
            shownPages.map((item) => {
              const Icon = item.icon;
              const score = pageScore(item, set, mode, catalog);
              const access = navAccess(item, set);
              const scoreReady = item.kind === 'page' || Boolean(catalog);
              const tone = !scoreReady || score.on === 0 ? 'empty' : score.on === score.total ? 'full' : 'partial';
              const pageOpen = mode === 'deny' ? !access.checked : access.checked;
              const accessLabel = mode === 'deny'
                ? (access.checked ? `Stop blocking ${item.label}` : `Block ${item.label}`)
                : mode === 'grant'
                  ? (access.checked ? `Remove extra access to ${item.label}` : `Allow extra access to ${item.label}`)
                  : (access.checked ? `Remove access to ${item.label}` : `Allow ${item.label}`);
              const groupOpen = isGroupParent(item) && !collapsedGroups.has(item.id);
              return (
                <div
                  key={item.id}
                  className={`perm-nav-item${item.depth ? ' is-child' : ''}${selected.id === item.id ? ' active' : ''}`}
                >
                  <NavLock
                    open={pageOpen}
                    deny={mode === 'deny'}
                    disabled={disabled}
                    label={accessLabel}
                    onToggle={() => toggleNavAccess(item)}
                  />
                  {isGroupParent(item) ? (
                    <button
                      type="button"
                      className={`perm-nav-fold${groupOpen ? ' open' : ''}`}
                      aria-expanded={groupOpen}
                      aria-label={`${groupOpen ? 'Collapse' : 'Expand'} ${item.label}`}
                      onClick={() => toggleGroup(item.id)}
                    >
                      <ChevronDown size={14} aria-hidden="true" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="perm-nav-open"
                    aria-current={selected.id === item.id ? 'true' : undefined}
                    onClick={() => {
                      setSelectedId(item.id);
                      setFieldQuery('');
                    }}
                  >
                    <Icon size={15} aria-hidden="true" />
                    <span>{item.label}</span>
                    {signedInIds?.has(item.id) ? (
                      <span className="perm-nav-signed-in" title="Open to all signed-in users">
                        <Globe size={12} aria-label="Open to all signed-in users" />
                      </span>
                    ) : null}
                    <em className={`perm-nav-count ${tone}`}>{scoreReady ? `${score.on}/${score.total}` : '—'}</em>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      <section className="perm-rights" aria-label={`${selected.label} ${copy.rights}`}>
        <header className="perm-rights-head">
          <div className="perm-rights-title">
            <SelectedIcon size={16} aria-hidden="true" />
            <div>
              <h3>{selected.label} {copy.rights}</h3>
              <p>{copy.hint}</p>
            </div>
          </div>
          <div className="perm-rights-actions">
            <button type="button" disabled={disabled} onClick={() => applyPage(selected, true)}>Select all</button>
            <button type="button" disabled={disabled} onClick={() => applyPage(selected, false)}>Clear</button>
          </div>
        </header>

        {selected.kind === 'area' && selected.tables.some((t) => t.id === 'exams') && (() => {
          const examsEntry = tableEntry(set, 'exams');
          const viewAllChecked = Boolean(examsEntry.actions?.view_all);
          return (
            <div className="perm-special-toggle">
              <div className="perm-special-toggle-copy">
                <strong>{mode === 'deny' ? 'Block seeing all exams' : 'See all exams'}</strong>
                <span>
                  {mode === 'deny'
                    ? 'Only show exams assigned to their tags in Exam Management, even if a group grants See all exams.'
                    : 'Show every exam in Exam Management, not only exams assigned to their tags. Rows inside each tab are set per tab.'}
                </span>
              </div>
              <PermCheck
                checked={viewAllChecked}
                disabled={disabled}
                label={mode === 'deny' ? 'Block seeing all exams' : 'See all exams'}
                onToggle={() =>
                  updateTable(selected, 'exams', (next) => {
                    if (viewAllChecked) {
                      delete next.actions.view_all;
                    } else {
                      next.actions.view_all = true;
                      if (mode !== 'deny') next.actions.view = true;
                    }
                  })
                }
              />
            </div>
          );
        })()}

        <div className="perm-rights-scroll">
          {selected.kind === 'area' && (catalog?.[selected.tables[0]?.id] || []).length > 8 && (
            <label className="perm-field-search">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={fieldQuery}
                placeholder="Search fields"
                onChange={(e) => setFieldQuery(e.target.value)}
              />
            </label>
          )}
          <table className="perm-rights-table">
            <thead>
              <tr>
                <th>Field</th>
                <th>
                  <div className="perm-col-head">
                    <span>View</span>
                    {selected.kind === 'area' && (catalog?.[selected.tables[0]?.id] || []).length > 0 && (() => {
                      const table = selected.tables[0];
                      const columns = catalog[table.id] || [];
                      const header = columnHeaderChecks(tableEntry(set, table.id), columns, mode);
                      return (
                        <PermCheck
                          checked={header.view}
                          partial={header.viewPartial}
                          disabled={disabled}
                          label={`${mode === 'deny' ? 'Block view of' : 'View'} all fields`}
                          onToggle={() => toggleAllFieldView(selected, table.id, columns)}
                        />
                      );
                    })()}
                  </div>
                </th>
                <th>
                  <div className="perm-col-head">
                    <span>Update</span>
                    {selected.kind === 'area' && (catalog?.[selected.tables[0]?.id] || []).length > 0 && (() => {
                      const table = selected.tables[0];
                      const columns = catalog[table.id] || [];
                      const header = columnHeaderChecks(tableEntry(set, table.id), columns, mode);
                      return (
                        <PermCheck
                          checked={header.update}
                          partial={header.updatePartial}
                          disabled={disabled}
                          label={`${mode === 'deny' ? 'Block updates to' : 'Update'} all fields`}
                          onToggle={() => toggleAllFieldUpdate(selected, table.id, columns)}
                        />
                      );
                    })()}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {selected.kind === 'page' ? (
                <tr>
                  <td>
                    <strong>{selected.label}</strong>
                    <small>{selected.description}</small>
                  </td>
                  <td>
                    <PermCheck
                      checked={Boolean(set.pages?.[selected.id])}
                      disabled={disabled}
                      label={`${mode === 'deny' ? 'Block' : 'Allow'} ${selected.label}`}
                      onToggle={() => togglePage(selected.id)}
                    />
                  </td>
                  <td><span className="perm-rights-na">—</span></td>
                </tr>
              ) : (
                selected.tables.map((table) => {
                  const entry = tableEntry(set, table.id);
                  const columns = catalog?.[table.id] || [];
                  const q = fieldQuery.trim().toLowerCase();
                  const shownFields = q
                    ? columns.filter((column) => `${column.label} ${column.key}`.toLowerCase().includes(q))
                    : columns;
                  return (
                    <React.Fragment key={table.id}>
                      {!catalog ? (
                        <tr>
                          <td colSpan={3}><small>Loading fields…</small></td>
                        </tr>
                      ) : columns.length === 0 ? (
                        <tr>
                          <td colSpan={3}><small>This table has no fields yet.</small></td>
                        </tr>
                      ) : (
                        <>
                        {shownFields.length === 0 ? (
                          <tr>
                            <td colSpan={3}><small>No fields match.</small></td>
                          </tr>
                        ) : shownFields.map((column) => {
                          const ticks = fieldChecks(entry, column.key, mode);
                          return (
                            <tr key={column.key} className="perm-field-row">
                              <td>
                                <span>{column.label}</span>
                              </td>
                              <td>
                                <PermCheck
                                  checked={ticks.view}
                                  disabled={disabled}
                                  label={`${mode === 'deny' ? 'Block view of' : 'View'} ${column.label}`}
                                  onToggle={() => toggleFieldView(selected, table.id, column.key)}
                                />
                              </td>
                              <td>
                                <PermCheck
                                  checked={ticks.update}
                                  disabled={disabled}
                                  label={`${mode === 'deny' ? 'Block updates to' : 'Update'} ${column.label}`}
                                  onToggle={() => toggleFieldUpdate(selected, table.id, column.key)}
                                />
                              </td>
                            </tr>
                          );
                        })}
                        </>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>

          {selected.kind === 'area' && selected.tables.map((table) => {
            const t = tableEntry(set, table.id);
            const open = openTables.has(table.id);
            const columns = catalog?.[table.id] || [];
            const columnRules = Object.keys(t.columns || {}).length;
            const rowRules = t.rows?.rules?.length || 0;
            const hasAccess = mode === 'deny' ? Object.keys(t.actions || {}).length > 0 : Boolean(t.actions?.view);
            if (!hasAccess && columnRules === 0 && rowRules === 0) return null;
            return (
              <div key={table.id} className={`perm-table${open ? ' open' : ''}`}>
                <button
                  type="button"
                  className="perm-fine-tune"
                  aria-expanded={open}
                  onClick={() => toggleOpen(table.id)}
                >
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  <span>Fine-tune {table.label}</span>
                  <span className="perm-fine-tune-meta">
                    {[
                      columnRules ? `${columnRules} column${columnRules === 1 ? '' : 's'}` : null,
                      rowRules ? `${rowRules} row rule${rowRules === 1 ? '' : 's'}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'actions and rows'}
                  </span>
                  <ChevronDown size={14} className="perm-caret" aria-hidden="true" />
                </button>
                {open && (
                  <div className="perm-details">
                    <ActionsBlock
                      title={copy.actionsTitle}
                      actions={t.actions || {}}
                      mode={mode}
                      disabled={disabled}
                      onToggle={(a) => toggleAction(selected, table.id, a)}
                    />
                    <RowsBlock
                      copy={copy}
                      mode={mode}
                      tagFilter={
                        supportsTagRowFilter(table.id)
                          ? {
                              allRows: Boolean(t.actions?.all_rows),
                              onChange: (allRows) =>
                                updateTable(selected, table.id, (next) => {
                                  if (allRows) {
                                    next.actions.all_rows = true;
                                    if (mode !== 'deny') next.actions.view = true;
                                  } else {
                                    delete next.actions.all_rows;
                                  }
                                }),
                            }
                          : null
                      }
                      rules={t.rows?.rules || []}
                      fields={uniqueByKey([...columns, ...(SYSTEM_RULE_FIELDS[table.id] || [])])}
                      disabled={disabled}
                      onChange={(rules) =>
                        updateTable(selected, table.id, (next) => {
                          next.rows.rules = rules;
                        })
                      }
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

/** Drops empty table entries / incomplete rules before saving (the server normalizes again). */
export const cleanPermissionSet = (set) => {
  const out = { pages: { ...(set?.pages || {}) }, tables: {} };
  Object.entries(set?.tables || {}).forEach(([tid, t]) => {
    const rules = (t.rows?.rules || []).filter((r) => {
      const op = ROW_RULE_OPS.find((o) => o.id === r.op);
      return r.field && op && (!op.needsValues || (r.values || []).length > 0);
    });
    const entry = {};
    if (Object.keys(t.actions || {}).length) entry.actions = t.actions;
    if (Object.keys(t.columns || {}).length) entry.columns = t.columns;
    if (rules.length) entry.rows = { rules };
    if (Object.keys(entry).length) out.tables[tid] = entry;
  });
  return out;
};
