import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Settings } from 'lucide-react';
import {
  deviceMasterTableId,
  DATA_DOWNLOAD_SUMMARY_FIELDS,
  AADHAAR_FAILED_REASON_SUMMARY_FIELDS,
  NON_AADHAAR_ENROLLMENT_SUMMARY_FIELDS,
  TRAINING_SUMMARY_FIELDS,
  SYNC_PENDING_SUMMARY_FIELDS,
  CSR_SUMMARY_FIELDS,
  SCAN_BUT_NOT_ENROLL_FIELDS,
} from '@exam-view/shared';
import { apiClient } from '../api/client';
import { IconButton } from '../components/Button';
import { PageHeading, PageShell } from '../components/PageHeading';
import { DynamicTable, TableSkeleton } from '../components/DynamicTable';
import { useToast } from '../components/ui/Toast';
import { TABLE_IDS } from '../constants/tableIds';
import { useAccess, applyColumnAccess, tablePermissions } from '../hooks/useAccess';
import { useDeviceMasterBioExam } from '../hooks/useDeviceMasterBioExam.jsx';
import { useDeviceMasterCreated } from '../hooks/useDevicesQuery';
import { DeviceMasterMissing } from './exams/DeviceMasterMissing';
import {
  fetchDeviceTabPage,
  useDeviceTabFacets,
  useDeviceTabFields,
  useDeviceTabList,
  useInvalidateDeviceTab,
} from '../hooks/useDeviceTabQuery';
import { deviceFacetKeysFromColumns, deviceListFiltersSig } from '../hooks/deviceListQueryHelpers';
import { useDeviceMasterListPage } from '../hooks/useDeviceMasterListPage';
import { queryKeys } from '../api/queryKeys';
import { useTableLayoutPrefs } from '../hooks/useTableLayoutPrefs';
import { DeviceApiModal } from './DeviceApiModal';
import { buildFieldColumns } from './exams/examTableAdapter';
import { useConfigLists } from './settings/useConfigLists';
import './ExamsPage.css';

/** Layout prefs id per Device Master report tab (falls back to a stable namespaced key). */
const LAYOUT_ID_BY_VIEW = {
  'stats-center': TABLE_IDS.DEVICE_STATS_CENTER,
  oprsummary: TABLE_IDS.DEVICE_OPRSUMMARY,
  'sync-pending': TABLE_IDS.DEVICE_SYNC_PENDING,
  'data-download': TABLE_IDS.DEVICE_DATA_DOWNLOAD,
  training: TABLE_IDS.DEVICE_TRAINING,
  'non-aadhaar-enrollments': TABLE_IDS.DEVICE_NON_AADHAAR_ENROLLMENTS,
  'aadhaar-enrollments': TABLE_IDS.DEVICE_AADHAAR_ENROLLMENTS,
  csr: TABLE_IDS.DEVICE_CSR,
  'scan-but-not-enroll': TABLE_IDS.DEVICE_SCAN_BUT_NOT_ENROLL,
  'modality-report': TABLE_IDS.DEVICE_MODALITY_REPORT,
  'modality-summary': TABLE_IDS.DEVICE_MODALITY_SUMMARY,
  'aadhaar-failed-reason': TABLE_IDS.DEVICE_AADHAAR_FAILED_REASON,
};

/** Tabs that show aggregated report rows instead of raw TrustView lines. */
const AGGREGATED_SUMMARY_VIEWS = new Set([
  'oprsummary',
  'data-download',
  'aadhaar-failed-reason',
  'non-aadhaar-enrollments',
  'sync-pending',
  'csr',
  'scan-but-not-enroll',
]);
/** Computed report tabs are read-only: no row edit, delete, or actions column. */
const AGGREGATED_TABLE_FEATURES = {
  enableActionsColumn: false,
  enableAddRow: false,
  enableImport: false,
  enableCellEditing: false,
  enableContextMenu: false,
  enableRowSelection: false,
};

const AGGREGATED_COUNT_KEYS = {
  oprsummary: new Set(['inv_id', 'phone', 'device', 'enrollment_count']),
  'data-download': new Set(['device']),
  'aadhaar-failed-reason': new Set(['count', 'fingerprint', 'face', 'iris']),
  'non-aadhaar-enrollments': new Set([
    'unique_device_count',
    'unique_bio_device_count',
    'biodevice',
    'photo_matched_yes',
    'photo_matched_no',
    'scanned_yes',
    'scanned_no',
  ]),
  'sync-pending': new Set(['sync_pending_count']),
  csr: new Set(['count']),
};

/**
 * Read-mostly table for Device Master report tabs (Stats Center, Training, …).
 * Columns come from the tab’s latest preset (+ fixed Date/Shift); rows from the fetch API.
 */
export const DeviceMasterReportPage = ({ view }) => {
  const viewKey = String(view?.tab || '').trim();
  const Icon = view?.icon;
  const accessTableId = deviceMasterTableId(viewKey) || 'devices';
  const layoutTableId = LAYOUT_ID_BY_VIEW[viewKey] || `device_report_${viewKey}_v1`;
  const { access, can } = useAccess();
  const configVersion = useConfigLists();
  const { examId: bioExamId, examsReady, isBioExam, label: examLabel, selectedExamId } = useDeviceMasterBioExam();
  const masterCreated = useDeviceMasterCreated(bioExamId, { enabled: can('devices', 'view') });
  const [isDarkMode, setIsDarkMode] = useState(
    () =>
      document.documentElement.getAttribute('data-theme') === 'dark' ||
      localStorage.getItem('theme') === 'dark',
  );
  const [apiOpen, setApiOpen] = useState(false);

  const {
    layoutReady,
    layoutPrefs,
    hasUserLayoutOverride,
    layoutEpoch,
    canSaveLayoutAsDefault,
    onLayoutPrefsChange,
    onSaveLayoutAsDefault,
    onResetLayoutToDefault,
  } = useTableLayoutPrefs(layoutTableId);

  const {
    rowsPage,
    setRowsPage,
    rowsPageSize,
    rowsSearch,
    rowsSearchInput,
    setRowsSearchInput,
    rowsFilters,
    onPageSizeChange,
    onFiltersChange,
  } = useDeviceMasterListPage(bioExamId, layoutPrefs);

  const fieldsQuery = useDeviceTabFields(viewKey);
  const listQuery = useDeviceTabList(viewKey, bioExamId, {
    page: rowsPage,
    limit: rowsPageSize,
    search: rowsSearch,
    filters: rowsFilters,
    enabled: layoutReady,
  });
  const listKey = queryKeys.deviceTabs.list(
    viewKey,
    bioExamId,
    rowsPage,
    rowsPageSize,
    rowsSearch,
    deviceListFiltersSig(rowsFilters),
  );
  const { invalidateList, invalidateFields, refetchList, setList } = useInvalidateDeviceTab(
    viewKey,
    bioExamId,
    listKey,
  );
  const fields = fieldsQuery.data || [];
  const rows = listQuery.data?.rows || [];
  const rowsTotal = Number(listQuery.data?.total) || 0;
  const showSkeleton =
    !layoutReady ||
    !examsReady ||
    masterCreated.isPending ||
    (fieldsQuery.isPending && !fieldsQuery.data) ||
    (Boolean(bioExamId) && listQuery.isPending && !listQuery.data);
  const deviceMasterMissing = examsReady && (!isBioExam || !masterCreated.created);

  const { addToast } = useToast();
  const setSuccessMsg = useCallback((message) => {
    if (message) addToast(message, 'success');
  }, [addToast]);
  const setErrorMsg = useCallback((message) => {
    if (message) addToast(message, 'error');
  }, [addToast]);

  const canConfigure = can('devices', 'configure') || can(accessTableId, 'configure');
  const isAggregatedSummary = AGGREGATED_SUMMARY_VIEWS.has(viewKey);
  const tablePerms = useMemo(() => {
    const base = tablePermissions(access, accessTableId) || {};
    // Aggregated summary rows use synthetic ids — delete is not supported.
    if (isAggregatedSummary) {
      return {
        ...base,
        create: false,
        edit: false,
        import: false,
        delete: false,
        export: base.export !== false,
      };
    }
    // Fetch operators with Param configure can delete rows they imported.
    if (can('devices', 'configure') && !base.delete) {
      return { ...base, delete: true, export: base.export !== false };
    }
    return Object.keys(base).length ? base : null;
  }, [access, accessTableId, can, isAggregatedSummary]);

  useEffect(() => {
    const sync = () => {
      setIsDarkMode(
        document.documentElement.getAttribute('data-theme') === 'dark' ||
          localStorage.getItem('theme') === 'dark',
      );
    };
    window.addEventListener('storage', sync);
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      window.removeEventListener('storage', sync);
      obs.disconnect();
    };
  }, []);

  useEffect(() => {
    if (fieldsQuery.isError) {
      setErrorMsg(
        fieldsQuery.error?.response?.data?.message || `Failed to load ${view?.label || 'tab'} columns.`,
      );
    }
  }, [fieldsQuery.isError, fieldsQuery.error, setErrorMsg, view?.label]);

  useEffect(() => {
    if (listQuery.isError) {
      setErrorMsg(
        listQuery.error?.response?.data?.message || `Failed to load ${view?.label || 'tab'} rows.`,
      );
    }
  }, [listQuery.isError, listQuery.error, setErrorMsg, view?.label]);

  const columns = useMemo(() => {
    // Data Download: Date | Shift indicate | Center Code | Device Count.
    if (viewKey === 'data-download') {
      return applyColumnAccess(
        buildFieldColumns(DATA_DOWNLOAD_SUMMARY_FIELDS).map((col) => ({ ...col, editable: false })),
        accessTableId,
        access,
      );
    }
    // Aadhaar Failed Reason matrix: Reasons | Count | FINGERPRINT | FACE | IRIS.
    if (viewKey === 'aadhaar-failed-reason') {
      return applyColumnAccess(
        buildFieldColumns(AADHAAR_FAILED_REASON_SUMMARY_FIELDS).map((col) => ({
          ...col,
          editable: false,
        })),
        accessTableId,
        access,
      );
    }
    // Non Aadhaar: Date + Shift + Centre + unique devices + Photo/Scanned Yes|No.
    if (viewKey === 'non-aadhaar-enrollments') {
      return applyColumnAccess(
        buildFieldColumns(NON_AADHAAR_ENROLLMENT_SUMMARY_FIELDS).map((col) => ({
          ...col,
          editable: false,
        })),
        accessTableId,
        access,
      );
    }
    // Training: Centre-wise unique Device / BioDevice counts and ID lists.
    if (viewKey === 'training') {
      return applyColumnAccess(
        buildFieldColumns(TRAINING_SUMMARY_FIELDS).map((col) => ({
          ...col,
          editable: false,
        })),
        accessTableId,
        access,
      );
    }
    // Sync Pending: Date + Shift + Centre + pending count.
    if (viewKey === 'sync-pending') {
      return applyColumnAccess(
        buildFieldColumns(SYNC_PENDING_SUMMARY_FIELDS).map((col) => ({
          ...col,
          editable: false,
        })),
        accessTableId,
        access,
      );
    }
    // Scan but not Enroll: Date | Center Code | Enroll in S1 not in S2 | Enroll in S2 not in S1.
    if (viewKey === 'scan-but-not-enroll') {
      return applyColumnAccess(
        buildFieldColumns(SCAN_BUT_NOT_ENROLL_FIELDS).map((col) => ({
          ...col,
          editable: false,
          width:
            col.key === 'enroll_in_s1_not_s2' || col.key === 'enroll_in_s2_not_s1'
              ? 360
              : col.key === 'date'
                ? 150
                : 140,
        })),
        accessTableId,
        access,
      );
    }
    // CSR: Date + Shift + Center + Count + Verified only.
    if (viewKey === 'csr') {
      return applyColumnAccess(
        buildFieldColumns(CSR_SUMMARY_FIELDS).map((col) => ({
          ...col,
          editable: false,
        })),
        accessTableId,
        access,
      );
    }
    const built = applyColumnAccess(buildFieldColumns(fields), accessTableId, access);
    if (!isAggregatedSummary) return built;
    const countKeys = AGGREGATED_COUNT_KEYS[viewKey] || new Set();
    return built.map((col) =>
      countKeys.has(col.key) ? { ...col, dataType: 'number', editable: false } : { ...col, editable: false },
    );
  }, [fields, access, accessTableId, configVersion, viewKey, isAggregatedSummary]);

  const facetKeys = useMemo(() => deviceFacetKeysFromColumns(columns), [columns]);
  const facetsQuery = useDeviceTabFacets(viewKey, bioExamId, {
    keys: facetKeys,
    search: rowsSearch,
    filters: rowsFilters,
    enabled: Boolean(listQuery.data) && facetKeys.length > 0,
  });

  const getExportRows = useCallback(async () => {
    const payload = await fetchDeviceTabPage({
      view: viewKey,
      examId: bioExamId,
      all: true,
      search: rowsSearch,
      filters: rowsFilters,
    });
    return payload.rows || [];
  }, [viewKey, bioExamId, rowsSearch, rowsFilters]);

  const refreshRows = useCallback(async () => {
    await Promise.all([refetchList(), invalidateFields()]);
  }, [refetchList, invalidateFields]);

  const handleRowDelete = useCallback(
    async (ids) => {
      if (AGGREGATED_SUMMARY_VIEWS.has(viewKey)) {
        throw new Error('This tab shows aggregated counts — clear via Replace fetch, not row delete.');
      }
      const list = Array.isArray(ids) ? ids.map(String) : [String(ids)];
      await apiClient.post(`/devices/tabs/${encodeURIComponent(viewKey)}/delete`, { ids: list });
      setList((prev) => (prev || []).filter((r) => !list.includes(String(r.rowId))));
      setSuccessMsg(`Deleted ${list.length} row${list.length === 1 ? '' : 's'}.`);
      await invalidateList();
    },
    [viewKey, setList, setSuccessMsg, invalidateList],
  );

  const emptyHint = !bioExamId
    ? 'Select a bio exam in the header to load rows for this tab.'
    : fields.length === 0
      ? 'Map columns on a Device Preset for this tab (KEY + Bulk API header), then fetch.'
      : viewKey === 'scan-but-not-enroll'
        ? 'Open settings, enter the S1 and S2 shift ids, Save, then Fetch data.'
        : 'Use the gear to fetch this report type for the selected bio exam.';

  return (
    <PageShell fill className="tables-page--dynamic">
      <PageHeading
        title={view?.title || view?.label || 'Report'}
        actions={
          canConfigure ? (
            <IconButton label={`API fetch for ${view?.label || 'tab'}`} onClick={() => setApiOpen(true)}>
              <Settings size={16} strokeWidth={2} />
            </IconButton>
          ) : null
        }
      />

      <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column' }}>
        {showSkeleton ? (
          <TableSkeleton isDarkMode={isDarkMode} columns={Math.max(4, fields.length || 5)} />
        ) : deviceMasterMissing ? (
          <DeviceMasterMissing examLabel={selectedExamId ? examLabel : ''} />
        ) : !fields.length ? (
          <div className="dm-tab-empty" role="status">
            {Icon ? <Icon size={22} aria-hidden="true" /> : null}
            <div>
              <h4 className="dm-tab-empty-title">No {view?.label || 'report'} columns yet</h4>
              <p className="dm-tab-empty-hint">{emptyHint}</p>
            </div>
          </div>
        ) : (
          <DynamicTable
            key={`dm_report_${viewKey}_${layoutEpoch}_${configVersion}_${columns.map((c) => c.key).join(',')}`}
            tableId={layoutTableId}
            shareState={false}
            features={isAggregatedSummary ? AGGREGATED_TABLE_FEATURES : undefined}
            initialColumns={columns}
            initialRows={rows}
            rowsFetching={listQuery.isFetching}
            getExportRows={getExportRows}
            serverPagination={{
              totalRowCount: rowsTotal,
              page: rowsPage,
              pageSize: rowsPageSize,
              onPageChange: setRowsPage,
              onPageSizeChange,
              search: rowsSearchInput,
              onSearchChange: setRowsSearchInput,
              filters: rowsFilters,
              onFiltersChange,
              filterFacets: facetsQuery.data && typeof facetsQuery.data === 'object' ? facetsQuery.data : undefined,
              isFetching: listQuery.isFetching,
            }}
            layoutPrefs={layoutPrefs}
            onLayoutPrefsChange={onLayoutPrefsChange}
            canSaveLayoutAsDefault={canSaveLayoutAsDefault}
            hasUserLayoutOverride={hasUserLayoutOverride}
            onSaveLayoutAsDefault={
              canSaveLayoutAsDefault
                ? async (prefs) => {
                    const result = await onSaveLayoutAsDefault?.(prefs);
                    if (result?.message) {
                      if (result.ok) setSuccessMsg(result.message);
                      else setErrorMsg(result.message);
                    }
                  }
                : undefined
            }
            onResetLayoutToDefault={
              hasUserLayoutOverride
                ? async () => {
                    const result = await onResetLayoutToDefault?.();
                    if (result?.message) {
                      if (result.ok) setSuccessMsg(result.message);
                      else setErrorMsg(result.message);
                    }
                  }
                : undefined
            }
            onRowDelete={isAggregatedSummary ? undefined : handleRowDelete}
            onRefresh={refreshRows}
            permissions={{
              ...(tablePerms || {}),
              create: false,
              edit: false,
              import: false,
              delete: isAggregatedSummary ? false : tablePerms ? tablePerms.delete !== false : canConfigure,
              export: tablePerms ? tablePerms.export !== false : true,
            }}
            isDarkMode={isDarkMode}
          />
        )}
      </div>

      <DeviceApiModal
        open={apiOpen}
        onClose={() => setApiOpen(false)}
        onFetched={refreshRows}
        onNotify={setSuccessMsg}
        examId={bioExamId}
        view={viewKey}
        title={`${view?.label || 'Report'} · API request`}
      />
    </PageShell>
  );
};

export default DeviceMasterReportPage;
