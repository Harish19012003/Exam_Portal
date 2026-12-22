import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useToast } from '../components/ui/Toast';
import { useConfirm } from '../feedback';
import { Button, IconButton } from '../components/Button';
import { PageHeading, PageShell } from '../components/PageHeading';
import { DynamicTable, TableSkeleton } from '../components/DynamicTable';
import { CloudDownload, GraduationCap, ListPlus, Plus, RefreshCw, Settings, SlidersHorizontal } from 'lucide-react';
import { apiClient } from '../api/client';
import { useTableLayoutPrefs } from '../hooks/useTableLayoutPrefs';
import { createRowPatchBatcher } from '../hooks/useRowPatchBatcher';
import { useAccess, applyColumnAccess, tablePermissions } from '../hooks/useAccess';
import { usePortalTableFeatures, withPortalFeatureLocks } from '../hooks/usePortalTableFeatures';
import {
  fetchDevicePage,
  useDevicesFacets,
  useDevicesImportIndex,
  useInvalidateDevices,
  useDeviceMasterCreated,
  useDevicesConfig,
  useDevicesList,
} from '../hooks/useDevicesQuery';
import { deviceFacetKeysFromColumns, deviceListFiltersSig } from '../hooks/deviceListQueryHelpers';
import { useDeviceMasterListPage } from '../hooks/useDeviceMasterListPage';
import { queryKeys } from '../api/queryKeys';
import { useDeviceMasterBioExam } from '../hooks/useDeviceMasterBioExam.jsx';
import { TABLE_IDS } from '../constants/tableIds';
import { BulkFieldsModal } from './exams/BulkFieldsModal';
import { ExamFieldBuilder } from './exams/ExamFieldBuilder';
import { buildFieldColumns } from './exams/examTableAdapter';
import {
  importMatchKeysFromFields,
  pickDefaultMatchKey,
  runModeAwareImport,
} from './exams/runModeAwareImport';
import { useConfigLists } from './settings/useConfigLists';
import { DeviceApiModal } from './DeviceApiModal';
import { buildDeviceApiImportFields } from './deviceApiImportColumns';
import { deviceMasterViewMeta } from './deviceMasterViews';
import { DeviceMasterMissing } from './exams/DeviceMasterMissing';
import './ExamsPage.css';

/** `devices` keeps only these fixed columns; no custom field may use them. */
const RESERVED_DEVICE_KEYS = ['id', 'version', 'created_at', 'updated_at', 'exam_id'];
const SYSTEM_VALUE_KEYS = new Set(RESERVED_DEVICE_KEYS);
const VIEW = deviceMasterViewMeta('devices');

export const DeviceMasterPage = () => {
  const configVersion = useConfigLists();
  const { examId: bioExamId, examsReady, isBioExam, label: examLabel, selectedExamId } = useDeviceMasterBioExam();
  const masterCreated = useDeviceMasterCreated(bioExamId);
  const [isDarkMode, setIsDarkMode] = useState(() => {
    return document.documentElement.getAttribute('data-theme') === 'dark' ||
           localStorage.getItem('theme') === 'dark';
  });

  const {
    layoutReady,
    layoutPrefs,
    hasUserLayoutOverride,
    layoutEpoch,
    canSaveLayoutAsDefault,
    onLayoutPrefsChange,
    onSaveLayoutAsDefault,
    onResetLayoutToDefault,
  } = useTableLayoutPrefs(TABLE_IDS.DEVICES);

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
  const listQuery = useDevicesList(bioExamId, {
    page: rowsPage,
    limit: rowsPageSize,
    search: rowsSearch,
    filters: rowsFilters,
    enabled: layoutReady,
  });
  const listKey = queryKeys.devices.list(
    bioExamId,
    rowsPage,
    rowsPageSize,
    rowsSearch,
    deviceListFiltersSig(rowsFilters),
  );
  const configQuery = useDevicesConfig();
  const { invalidateList, refetchList, setList, setConfigFields } = useInvalidateDevices(bioExamId, listKey);
  const rows = listQuery.data?.rows || [];
  const rowsTotal = Number(listQuery.data?.total) || 0;
  const importIndexQuery = useDevicesImportIndex(bioExamId, Boolean(listQuery.data));
  const customFields = Array.isArray(configQuery.data?.fields) ? configQuery.data.fields : [];
  const showSkeleton =
    !layoutReady ||
    !examsReady ||
    masterCreated.isPending ||
    (Boolean(bioExamId) && listQuery.isPending && !listQuery.data) ||
    (configQuery.isPending && !configQuery.data);
  const deviceMasterMissing = examsReady && (!isBioExam || !masterCreated.created);

  // Confirmations and errors show as toasts (top right) instead of a banner that shifts the table down.
  const { addToast } = useToast();
  const confirm = useConfirm();
  const setSuccessMsg = useCallback((message) => { if (message) addToast(message, 'success'); }, [addToast]);
  const setErrorMsg = useCallback((message) => { if (message) addToast(message, 'error'); }, [addToast]);
  const [bulkFieldsOpen, setBulkFieldsOpen] = useState(false);
  const [manageFieldsOpen, setManageFieldsOpen] = useState(false);
  const [manageStartNew, setManageStartNew] = useState(false);
  const [apiOpen, setApiOpen] = useState(false);
  const [loadingShifts, setLoadingShifts] = useState(false);
  const [reportFetch, setReportFetch] = useState('');
  const saveChain = useRef(Promise.resolve());
  const [savingFields, setSavingFields] = useState(false);
  const [fieldsError, setFieldsError] = useState('');
  const [seedingImportFields, setSeedingImportFields] = useState(false);
  const importFieldsSeededRef = useRef(false);
  const { access, can } = useAccess();
  const canConfigure = can('devices', 'configure');
  const tablePerms = useMemo(() => tablePermissions(access, 'devices'), [access]);
  const persistFeatures = useCallback(async (features) => {
    const res = await apiClient.put('/devices/config', { features });
    setSuccessMsg('Feature Builder settings saved for everyone');
    return res;
  }, [setSuccessMsg]);
  const portalFeatures = usePortalTableFeatures({ canConfigure, persist: persistFeatures });
  const hydratedFeaturesRef = useRef(false);

  useEffect(() => {
    if (!configQuery.data || hydratedFeaturesRef.current) return;
    portalFeatures.hydrate(configQuery.data.features);
    hydratedFeaturesRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [configQuery.data]);

  useEffect(() => {
    if (configQuery.isError) {
      setErrorMsg(configQuery.error?.response?.data?.message || 'Failed to load device field configuration.');
    }
  }, [configQuery.isError, configQuery.error, setErrorMsg]);

  useEffect(() => {
    if (listQuery.isError) {
      setErrorMsg(listQuery.error?.response?.data?.message || 'Failed to load devices from the database.');
    }
  }, [listQuery.isError, listQuery.error, setErrorMsg]);

  const refreshRows = useCallback(async () => {
    await refetchList();
  }, [refetchList]);

  const loadShiftsFromToken = useCallback(async () => {
    if (!bioExamId) {
      setErrorMsg('Select a bio exam before loading shifts from the token.');
      return;
    }
    if (rowsTotal) {
      const ok = await confirm({
        title: 'Replace Param shifts?',
        message:
          'This loads every shift id, date, shift name, and ES/TS type from the saved token and replaces the current Param rows for this exam.',
        confirmLabel: 'Load shifts',
        destructive: true,
      });
      if (!ok) return;
    }
    setLoadingShifts(true);
    try {
      const res = await apiClient.post('/devices/shifts/load', {
        examId: String(bioExamId),
        confirmReplace: true,
      });
      const data = res.data?.data || res.data || {};
      const counts = data.shiftCounts || {};
      setSuccessMsg(
        `Loaded ${data.imported || 0} shift${data.imported === 1 ? '' : 's'} from token` +
          (counts.total ? ` (${counts.es || 0} ES, ${counts.ts || 0} TS)` : '') +
          '.',
      );
      await refetchList();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || err.message || 'Could not load shifts from the token.');
    } finally {
      setLoadingShifts(false);
    }
  }, [bioExamId, rowsTotal, refetchList, setErrorMsg, setSuccessMsg, confirm]);

  const fetchReportShortcut = useCallback(
    async (view) => {
      if (!bioExamId) {
        setErrorMsg('Select a bio exam before fetching this report.');
        return;
      }
      const training = view === 'training';
      const label = training ? 'Training' : 'Data Download';
      setReportFetch(view);
      try {
        const cfgRes = await apiClient.get('/devices/api-config', {
          params: { view, examId: String(bioExamId) },
        });
        const cfg = cfgRes.data?.data || cfgRes.data || {};
        const willReplace = training || cfg.mode === 'replace';
        if (willReplace) {
          const ok = await confirm({
            title: training ? 'Replace Training summaries?' : 'Replace Data Download rows?',
            message: training
              ? 'Training fetches each Param TS shift only, stores centre unique Device / BioDevice counts and ID lists, and replaces previous summaries.'
              : 'Replace mode deletes the existing Data Download rows for this exam once the new rows are saved.',
            confirmLabel: 'Fetch and replace',
            destructive: true,
          });
          if (!ok) return;
        }
        const res = await apiClient.post('/devices/sync', {
          confirmReplace: willReplace,
          mode: training ? 'replace' : undefined,
          examId: String(bioExamId),
          view,
        });
        const data = res.data?.data || res.data || {};
        setSuccessMsg(
          `${label}: imported ${data.imported || 0} row${data.imported === 1 ? '' : 's'}` +
            (data.skipped ? `, skipped ${data.skipped} already there` : '') +
            (data.removed ? `, removed ${data.removed} old` : '') +
            '.',
        );
      } catch (err) {
        setErrorMsg(err.response?.data?.message || err.message || `Could not fetch ${label}.`);
      } finally {
        setReportFetch('');
      }
    },
    [bioExamId, confirm, setErrorMsg, setSuccessMsg],
  );

  const openAddField = () => {
    setManageStartNew(true);
    setManageFieldsOpen(true);
  };
  const openManageFields = () => {
    setManageStartNew(false);
    setManageFieldsOpen(true);
  };
  const openBulkFields = () => {
    setFieldsError('');
    setBulkFieldsOpen(true);
  };

  const columns = useMemo(
    () => applyColumnAccess(buildFieldColumns(customFields), 'devices', access),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [customFields, access, configVersion],
  );
  const facetKeys = useMemo(() => deviceFacetKeysFromColumns(columns), [columns]);
  const facetsQuery = useDevicesFacets(bioExamId, {
    keys: facetKeys,
    search: rowsSearch,
    filters: rowsFilters,
    enabled: Boolean(listQuery.data) && facetKeys.length > 0,
  });
  const getExportRows = useCallback(async () => {
    const payload = await fetchDevicePage({
      examId: bioExamId,
      all: true,
      search: rowsSearch,
      filters: rowsFilters,
    });
    return payload.rows || [];
  }, [bioExamId, rowsSearch, rowsFilters]);

  /**
   * Fields drawer. Every change is saved immediately to the API.
   * The list updates optimistically and is restored if the server rejects the change.
   */
  const persistFields = (next) => {
    const keyById = new Map(customFields.map((f) => [f.id, f.key]));
    if (next.some((f) => keyById.has(f.id) && keyById.get(f.id) !== f.key)) {
      setErrorMsg('A field key cannot be changed after it is created because its data would be lost. Create a new field instead.');
      return;
    }
    const previous = customFields;
    const removed = previous.filter((f) => !next.some((n) => n.id === f.id));
    const added = next.some((n) => !previous.some((f) => f.id === n.id));
    setConfigFields(next);

    saveChain.current = saveChain.current.then(async () => {
      try {
        const res = await apiClient.put('/devices/config', { fields: next, confirmDrops: removed.length > 0 });
        const data = res.data?.data || res.data || {};
        if (Array.isArray(data.fields)) setConfigFields(data.fields);
        if (removed.length || added) await invalidateList();
      } catch (err) {
        setConfigFields(previous);
        setErrorMsg(err.response?.data?.message || err.message || 'Could not save the field change.');
      }
    });
  };

  const handleAddFields = async (newFields, updatedFields = []) => {
    const updatedById = new Map(updatedFields.map((f) => [f.id, f]));
    const base = customFields.map((f) => updatedById.get(f.id) || f);
    setSavingFields(true);
    setFieldsError('');
    try {
      const res = await apiClient.put('/devices/config', { fields: [...base, ...newFields] });
      const data = res.data?.data || res.data || {};
      setConfigFields(Array.isArray(data.fields) ? data.fields : [...base, ...newFields]);
      setBulkFieldsOpen(false);
      setErrorMsg('');
      const parts = [
        newFields.length && `Added ${newFields.length} field${newFields.length === 1 ? '' : 's'}`,
        updatedFields.length && `updated ${updatedFields.length}`,
      ].filter(Boolean);
      setSuccessMsg(`${parts.join(', ')} in the device table.`);
      await invalidateList();
    } catch (err) {
      setFieldsError(err.response?.data?.message || err.message || 'Could not save the fields.');
    } finally {
      setSavingFields(false);
    }
  };

  /** Persist the TrustView import columns (Shift type / code / Date / Shift indicate). */
  const seedApiImportFields = useCallback(async () => {
    if (!canConfigure || seedingImportFields || customFields.length > 0) return;
    setSeedingImportFields(true);
    setFieldsError('');
    const fields = buildDeviceApiImportFields();
    try {
      const res = await apiClient.put('/devices/config', { fields });
      const data = res.data?.data || res.data || {};
      setConfigFields(Array.isArray(data.fields) ? data.fields : fields);
      setSuccessMsg('Added Shift type, Shift code, Date, and Shift indicate.');
      await invalidateList();
    } catch (err) {
      importFieldsSeededRef.current = false;
      setErrorMsg(err.response?.data?.message || err.message || 'Could not add the import columns.');
    } finally {
      setSeedingImportFields(false);
    }
  }, [canConfigure, seedingImportFields, customFields.length, setConfigFields, setSuccessMsg, setErrorMsg, invalidateList]);

  // Empty Device Master → apply the API import column setup once.
  useEffect(() => {
    if (!canConfigure || showSkeleton || !configQuery.isSuccess) return;
    if (customFields.length > 0 || importFieldsSeededRef.current || seedingImportFields) return;
    importFieldsSeededRef.current = true;
    seedApiImportFields();
  }, [
    canConfigure,
    showSkeleton,
    configQuery.isSuccess,
    customFields.length,
    seedingImportFields,
    seedApiImportFields,
  ]);

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDarkMode(document.documentElement.getAttribute('data-theme') === 'dark');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);


  // ── Bulk update: PATCH every selected device, then confirm once for the whole operation ──
  const handleBulkUpdate = async (items) => {
    if (!items?.length) return;
    const results = await Promise.allSettled(
      items.map((item) =>
        apiClient.patch(`/devices/${encodeURIComponent(item.rowId)}`, {
          values: item.values,
          version: item.row?.version,
        }),
      ),
    );
    const failed = results.filter((r) => r.status === 'rejected');
    const done = items.length - failed.length;
    if (done) setSuccessMsg(`${done} device${done === 1 ? '' : 's'} updated.`);
    if (failed.length) {
      const reason = failed[0].reason;
      setErrorMsg(
        `${failed.length} device${failed.length === 1 ? '' : 's'} could not be updated` +
          (reason?.response?.data?.message ? `: ${reason.response.data.message}` : '.'),
      );
    }
    await invalidateList();
  };

  // ── Persistent row update (single PATCH or coalesced /devices/bulk-patch) ───
  const rowPatchBatcherRef = useRef(null);
  const bioExamIdRef = useRef(bioExamId);
  bioExamIdRef.current = bioExamId;
  if (!rowPatchBatcherRef.current) {
    rowPatchBatcherRef.current = createRowPatchBatcher({
      updateSingle: async ({ rowId, values, version }) => {
        const res = await apiClient.patch(`/devices/${encodeURIComponent(rowId)}`, {
          values,
          version,
        });
        return { batched: false, saved: res.data?.data || res.data || {} };
      },
      updateBulk: async (patches) => {
        await apiClient.post('/devices/bulk-patch', {
          examId: bioExamIdRef.current,
          patches: patches.map(({ id, values }) => ({ id, values })),
        });
        return { batched: true };
      },
    });
  }

  const handleRowUpdate = async (rowId, updatedValues, updatedRow) => {
    try {
      const outcome = await rowPatchBatcherRef.current.update(rowId, updatedValues, {
        version: updatedRow?.version,
      });
      const saved = outcome?.saved || {};

      setList((prev) =>
        prev.map((r) =>
          r.rowId === String(rowId)
            ? {
                ...r,
                version: saved.version || (r.version || 1) + 1,
                values: {
                  ...r.values,
                  ...(outcome?.batched
                    ? updatedValues
                    : Object.fromEntries(Object.entries(saved).filter(([k]) => !SYSTEM_VALUE_KEYS.has(k)))),
                },
              }
            : r,
        ),
      );
      if (!outcome?.batched) setSuccessMsg('Device updated successfully.');
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || err.message || 'Failed to update device in database.');
      await invalidateList();
    }
  };

  // ── Persistent row delete ───────────────────────────────────────────────────
  const handleRowDelete = async (rowIds) => {
    const ids = Array.isArray(rowIds) ? rowIds : [rowIds];
    if (ids.length === 0) return;

    try {
      await apiClient.post('/devices/delete', { ids });
      const idSet = new Set(ids.map(String));
      setList((prev) => prev.filter((r) => !idSet.has(r.rowId)));
      setSuccessMsg(ids.length === 1 ? 'Device deleted successfully.' : `${ids.length} devices deleted successfully.`);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || err.message || 'Failed to delete device from database.');
      await invalidateList();
    }
  };

  const importMatchKeys = useMemo(() => importMatchKeysFromFields(customFields), [customFields]);
  const importDefaultMatchKey = useMemo(
    () => pickDefaultMatchKey(importMatchKeys, ['serial_number', 'serial_no', 'device_code', 'imei', 'code']),
    [importMatchKeys],
  );
  const importExistingRows = useMemo(
    () =>
      (importIndexQuery.data?.rows || []).map((r) => ({
        id: String(r.rowId || r.id),
        values: r.values && typeof r.values === 'object' ? r.values : {},
      })),
    [importIndexQuery.data],
  );

  // ── CSV / paste import: Add / Update / Upsert / Replace all ──
  const handleImportRows = async (csvRows, handlers) => {
    if (!bioExamId) {
      const msg = 'Select a bio exam before importing Param rows.';
      setErrorMsg(msg);
      throw new Error(msg);
    }
    const mode = handlers?.mode || 'add';
    const matchKey = String(handlers?.matchKey || '').trim();
    const byHeader = new Map();
    customFields.forEach((f) => {
      byHeader.set(String(f.key).toLowerCase(), f.key);
      byHeader.set(String(f.label).toLowerCase(), f.key);
    });

    const importRows = (Array.isArray(csvRows) ? csvRows : [])
      .map((row) => {
        const v = {};
        Object.entries(row || {}).forEach(([header, raw]) => {
          const key = byHeader.get(String(header).trim().toLowerCase());
          if (key) v[key] = raw;
        });
        return v;
      })
      .filter((v) => Object.values(v).some((x) => String(x ?? '').trim() !== ''));

    if (importRows.length === 0) {
      const msg = 'No rows matched your device fields. CSV headers must be a field label or key.';
      setErrorMsg(msg);
      throw new Error(msg);
    }

    try {
      const result = await runModeAwareImport({
        mode,
        matchKey: matchKey || importDefaultMatchKey,
        rows: importRows,
        existingRows: importExistingRows,
        chunkSize: 400,
        onProgress: handlers?.onProgress,
        createBatch: async (batch) => {
          await apiClient.post('/devices/import', { examId: bioExamId, rows: batch });
        },
        updateBatch: async (batch) => {
          try {
            await apiClient.post('/devices/bulk-patch', { examId: bioExamId, patches: batch });
          } catch (err) {
            throw new Error(err.response?.data?.message || err.message || 'could not be updated');
          }
        },
        deleteMany: async (ids) => {
          await apiClient.post('/devices/delete', { ids });
        },
      });
      setErrorMsg('');
      const { created, updated, deleted, failures } = result;
      const failHint = failures.length ? ` (${failures.length} failed)` : '';
      if (mode === 'replace') {
        setSuccessMsg(`Replace all — removed ${deleted}, created ${created} device${created === 1 ? '' : 's'}${failHint}.`);
      } else if (mode === 'update') {
        setSuccessMsg(`Updated ${updated} matching device${updated === 1 ? '' : 's'}${failHint}.`);
      } else if (mode === 'upsert') {
        setSuccessMsg(`Upserted devices — updated ${updated}, created ${created}${failHint}.`);
      } else {
        setSuccessMsg(`Imported ${created} device${created === 1 ? '' : 's'}${failHint}.`);
      }
      await invalidateList();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || err.message || 'Failed to import devices.');
      throw err;
    }
  };

  return (
    <PageShell fill className="tables-page--dynamic">
      {/* Page Header */}
      <PageHeading
        className="device-param-heading"
        title={VIEW.title}
        actions={
          canConfigure ? (
            <>
              <IconButton
                label={reportFetch === 'data-download' ? 'Fetching Data Download…' : 'Data Download'}
                onClick={() => fetchReportShortcut('data-download')}
                disabled={Boolean(reportFetch) || loadingShifts || !bioExamId || deviceMasterMissing}
              >
                <CloudDownload size={16} strokeWidth={2} />
              </IconButton>
              <IconButton
                label={reportFetch === 'training' ? 'Fetching Training…' : 'Training'}
                onClick={() => fetchReportShortcut('training')}
                disabled={Boolean(reportFetch) || loadingShifts || !bioExamId || deviceMasterMissing}
              >
                <GraduationCap size={16} strokeWidth={2} />
              </IconButton>
              <IconButton
                label={loadingShifts ? 'Loading shifts…' : 'Auto-Load from Token'}
                onClick={loadShiftsFromToken}
                disabled={loadingShifts || Boolean(reportFetch) || !bioExamId}
              >
                <RefreshCw size={16} strokeWidth={2} />
              </IconButton>
              <IconButton label="Fetch data from an API (admin)" onClick={() => setApiOpen(true)}>
                <Settings size={16} strokeWidth={2} />
              </IconButton>
              <IconButton label="Field builder (admin)" onClick={openManageFields}>
                <SlidersHorizontal size={16} strokeWidth={2} />
              </IconButton>
            </>
          ) : null
        }
      />

      {/* Main Device Master table */}
      <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column' }}>
        {showSkeleton ? (
          <TableSkeleton isDarkMode={isDarkMode} columns={Math.max(4, customFields.length || 5)} />
        ) : deviceMasterMissing ? (
          <DeviceMasterMissing examLabel={selectedExamId ? examLabel : ''} canCreate={canConfigure && isBioExam} />
        ) : customFields.length === 0 ? (
          <div
            style={{
              padding: '3rem 1.5rem',
              textAlign: 'center',
              color: 'var(--text-secondary, #6b7280)',
              background: 'var(--bg-card, #ffffff)',
              border: '1px dashed var(--border-color, #e5e7eb)',
              borderRadius: '14px',
            }}
          >
            <p style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary, #030712)' }}>
              {seedingImportFields ? 'Adding import columns…' : 'No device fields yet'}
            </p>
            <p style={{ margin: '6px 0 0', fontSize: '13px' }}>
              {canConfigure
                ? seedingImportFields
                  ? 'Saving Shift type, Shift code, Date, and Shift indicate.'
                  : 'Add the columns this table needs, one at a time or many at once.'
                : 'An administrator needs to create the device fields first.'}
            </p>
            {canConfigure && !seedingImportFields && (
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '18px' }}>
                <Button variant="primary" icon={<Plus size={16} />} onClick={() => seedApiImportFields()}>
                  Add shift columns
                </Button>
                <Button icon={<Plus size={16} />} onClick={openAddField}>
                  Add a field
                </Button>
                <Button icon={<ListPlus size={16} />} onClick={openBulkFields}>
                  Bulk add fields
                </Button>
              </div>
            )}
          </div>
        ) : (
          <DynamicTable
            key={`devices_layout_${layoutEpoch}_${configVersion}_${customFields.map((f) => f.key).join(',')}`}
            tableId={TABLE_IDS.DEVICES}
            shareState={false}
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
            onRowUpdate={handleRowUpdate}
            onBulkUpdate={handleBulkUpdate}
            onRowDelete={handleRowDelete}
            onRefresh={refreshRows}
            onImportRows={handleImportRows}
            importMatchKeys={importMatchKeys}
            importDefaultMatchKey={importDefaultMatchKey}
            importExistingRows={importExistingRows}
            importAllowReplaceAll
            permissions={tablePerms}
            isDarkMode={isDarkMode}
            usePortalFeatures
            enableFeatureBuilder={canConfigure}
            onFeaturesChange={canConfigure ? portalFeatures.onChange : undefined}
            onSaveFeatures={canConfigure ? portalFeatures.save : undefined}
            isSavingFeatures={portalFeatures.saving}
            featuresDirty={portalFeatures.dirty}
            features={withPortalFeatureLocks(portalFeatures.features)}
          />
        )}
      </div>

      <DeviceApiModal
        open={apiOpen}
        onClose={() => setApiOpen(false)}
        onFetched={refreshRows}
        onNotify={setSuccessMsg}
        examId={bioExamId}
        view="devices"
        title="Param · API request"
      />

      <ExamFieldBuilder
        open={manageFieldsOpen}
        fields={customFields}
        startWithNewField={manageStartNew}
        onClose={() => { setManageFieldsOpen(false); setManageStartNew(false); }}
        onChange={persistFields}
        title="Device fields"
        reservedKeys={RESERVED_DEVICE_KEYS}
        allowUnique
        deleteConfirm={(f) =>
          `Delete field "${f.label}"? Its column and all device data stored in it will be permanently removed.`
        }
        bulkModalProps={{
          title: 'Bulk add / edit device fields',
          labelPlaceholder: 'e.g. Serial Number',
          keyPlaceholder: 'serial_number',
        }}
      />

      {bulkFieldsOpen && (
        <BulkFieldsModal
          title="Bulk add / edit device fields"
          labelPlaceholder="e.g. Serial Number"
          keyPlaceholder="serial_number"
          fields={customFields}
          reservedKeys={RESERVED_DEVICE_KEYS}
          allowUnique
          saving={savingFields}
          error={fieldsError}
          onClose={() => setBulkFieldsOpen(false)}
          onAdd={handleAddFields}
        />
      )}
    </PageShell>
  );
};

export default DeviceMasterPage;
