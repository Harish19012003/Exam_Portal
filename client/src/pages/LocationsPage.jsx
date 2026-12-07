import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useToast } from '../components/ui/Toast';
import { Button, IconButton } from '../components/Button';
import { PageHeading, PageShell } from '../components/PageHeading';
import { DynamicTable, TableSkeleton } from '../components/DynamicTable';
import { ListPlus, Plus, SlidersHorizontal } from 'lucide-react';
import { apiClient } from '../api/client';
import { useTableLayoutPrefs } from '../hooks/useTableLayoutPrefs';
import { useAccess, applyColumnAccess, tablePermissions } from '../hooks/useAccess';
import { usePortalTableFeatures, withPortalFeatureLocks } from '../hooks/usePortalTableFeatures';
import {
  useInvalidateLocations,
  useLocationsConfig,
  useLocationsList,
} from '../hooks/useLocationsQuery';
import { TABLE_IDS } from '../constants/tableIds';
import { BulkFieldsModal } from './exams/BulkFieldsModal';
import { ExamFieldBuilder } from './exams/ExamFieldBuilder';
import { buildExamTableColumns } from './exams/examTableAdapter';
import {
  importMatchKeysFromFields,
  pickDefaultMatchKey,
  runModeAwareImport,
} from './exams/runModeAwareImport';
import { useConfigLists } from './settings/useConfigLists';
import './ExamsPage.css';

/** System keys reserved on `locations`; fixed business columns cannot be deleted. */
const RESERVED_LOCATION_KEYS = ['id', 'version', 'created_at', 'updated_at'];
/** Fixed Location DB columns — always present; cannot be deleted from the field builder. */
const FIXED_LOCATION_KEYS = ['center_code', 'state', 'city_name', 'center_name', 'center_address'];

/** Keys that stay on the row shell (not merged into cell values on PATCH response). */
const META_VALUE_KEYS = new Set(['id', 'version']);

export const LocationsPage = () => {
  const configVersion = useConfigLists();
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
  } = useTableLayoutPrefs(TABLE_IDS.LOCATIONS);

  const listQuery = useLocationsList();
  const configQuery = useLocationsConfig();
  const { invalidateList, refetchList, setList, setConfigFields } = useInvalidateLocations();
  const rows = listQuery.data || [];
  const customFields = Array.isArray(configQuery.data?.fields) ? configQuery.data.fields : [];
  const showSkeleton =
    !layoutReady || (listQuery.isPending && !listQuery.data) || (configQuery.isPending && !configQuery.data);

  // Confirmations and errors show as toasts (top right) instead of a banner that shifts the table down.
  const { addToast } = useToast();
  const setSuccessMsg = useCallback((message) => { if (message) addToast(message, 'success'); }, [addToast]);
  const setErrorMsg = useCallback((message) => { if (message) addToast(message, 'error'); }, [addToast]);
  const [bulkFieldsOpen, setBulkFieldsOpen] = useState(false);
  const [manageFieldsOpen, setManageFieldsOpen] = useState(false);
  const [manageStartNew, setManageStartNew] = useState(false);
  const saveChain = useRef(Promise.resolve());
  const [savingFields, setSavingFields] = useState(false);
  const [fieldsError, setFieldsError] = useState('');
  const { access, can } = useAccess();
  const canConfigure = can('locations', 'configure');
  const tablePerms = useMemo(() => tablePermissions(access, 'locations'), [access]);
  const persistFeatures = useCallback(async (features) => {
    const res = await apiClient.put('/locations/config', { features });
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
      setErrorMsg(configQuery.error?.response?.data?.message || 'Failed to load location field configuration.');
    }
  }, [configQuery.isError, configQuery.error, setErrorMsg]);

  useEffect(() => {
    if (listQuery.isError) {
      setErrorMsg(listQuery.error?.response?.data?.message || 'Failed to load locations from the database.');
    }
  }, [listQuery.isError, listQuery.error, setErrorMsg]);

  const refreshRows = useCallback(async () => {
    await refetchList();
  }, [refetchList]);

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
    () => applyColumnAccess(buildExamTableColumns(customFields), 'locations', access),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [customFields, access, configVersion],
  );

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
    if (removed.some((f) => FIXED_LOCATION_KEYS.includes(f.key))) {
      setErrorMsg('Fixed Location DB columns cannot be removed: center_code, state, city_name, center_name, center_address.');
      return;
    }
    const added = next.some((n) => !previous.some((f) => f.id === n.id));
    setConfigFields(next);

    saveChain.current = saveChain.current.then(async () => {
      try {
        const res = await apiClient.put('/locations/config', { fields: next, confirmDrops: removed.length > 0 });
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
      const res = await apiClient.put('/locations/config', { fields: [...base, ...newFields] });
      const data = res.data?.data || res.data || {};
      setConfigFields(Array.isArray(data.fields) ? data.fields : [...base, ...newFields]);
      setBulkFieldsOpen(false);
      setErrorMsg('');
      const parts = [
        newFields.length && `Added ${newFields.length} field${newFields.length === 1 ? '' : 's'}`,
        updatedFields.length && `updated ${updatedFields.length}`,
      ].filter(Boolean);
      setSuccessMsg(`${parts.join(', ')} in the location table.`);
      await invalidateList();
    } catch (err) {
      setFieldsError(err.response?.data?.message || err.message || 'Could not save the fields.');
    } finally {
      setSavingFields(false);
    }
  };

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDarkMode(document.documentElement.getAttribute('data-theme') === 'dark');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);


  // ── Bulk update: PATCH every selected location, then confirm once for the whole operation ──
  const handleBulkUpdate = async (items) => {
    if (!items?.length) return;
    const results = await Promise.allSettled(
      items.map((item) =>
        apiClient.patch(`/locations/${encodeURIComponent(item.rowId)}`, {
          values: item.values,
          version: item.row?.version,
        }),
      ),
    );
    const failed = results.filter((r) => r.status === 'rejected');
    const done = items.length - failed.length;
    if (done) setSuccessMsg(`${done} location${done === 1 ? '' : 's'} updated.`);
    if (failed.length) {
      const reason = failed[0].reason;
      setErrorMsg(
        `${failed.length} location${failed.length === 1 ? '' : 's'} could not be updated` +
          (reason?.response?.data?.message ? `: ${reason.response.data.message}` : '.'),
      );
    }
    await invalidateList();
  };

  // ── Persistent row update ───────────────────────────────────────────────────
  const handleRowUpdate = async (rowId, updatedValues, updatedRow) => {
    try {
      const res = await apiClient.patch(`/locations/${encodeURIComponent(rowId)}`, {
        values: updatedValues,
        version: updatedRow?.version,
      });
      const saved = res.data?.data || res.data || {};

      setList((prev) =>
        prev.map((r) =>
          r.rowId === String(rowId)
            ? {
                ...r,
                version: saved.version || (r.version || 1) + 1,
                values: {
                  ...r.values,
                  ...Object.fromEntries(Object.entries(saved).filter(([k]) => !META_VALUE_KEYS.has(k))),
                },
              }
            : r,
        ),
      );
      setSuccessMsg('Location updated successfully.');
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || err.message || 'Failed to update location in database.');
      await invalidateList();
    }
  };

  // ── Persistent row delete ───────────────────────────────────────────────────
  const handleRowDelete = async (rowIds) => {
    const ids = Array.isArray(rowIds) ? rowIds : [rowIds];
    if (ids.length === 0) return;

    try {
      await apiClient.post('/locations/delete', { ids });
      const idSet = new Set(ids.map(String));
      setList((prev) => prev.filter((r) => !idSet.has(r.rowId)));
      setSuccessMsg(ids.length === 1 ? 'Location deleted successfully.' : `${ids.length} locations deleted successfully.`);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || err.message || 'Failed to delete location from database.');
      await invalidateList();
    }
  };

  const importMatchKeys = useMemo(() => importMatchKeysFromFields(customFields), [customFields]);
  const importDefaultMatchKey = useMemo(
    () => pickDefaultMatchKey(importMatchKeys, ['center_code', 'code']),
    [importMatchKeys],
  );
  const importExistingRows = useMemo(
    () =>
      (rows || []).map((r) => ({
        id: String(r.rowId || r.id),
        values: r.values && typeof r.values === 'object' ? r.values : {},
      })),
    [rows],
  );

  // ── CSV / paste import: Add / Update / Upsert / Replace all ──
  const handleImportRows = async (csvRows, handlers) => {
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
      const msg = 'No rows matched your location fields. CSV headers must be a field label or key.';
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
          await apiClient.post('/locations/import', { rows: batch });
        },
        updateOne: async (id, values) => {
          await apiClient.patch(`/locations/${encodeURIComponent(id)}`, { values });
        },
        deleteMany: async (ids) => {
          await apiClient.post('/locations/delete', { ids });
        },
        deleteAll: async () => {
          const res = await apiClient.post('/locations/delete', { all: true });
          return res?.data?.data?.deleted ?? res?.data?.deleted ?? importExistingRows.length;
        },
      });
      setErrorMsg('');
      const { created, updated, deleted, failures } = result;
      const failHint = failures.length ? ` (${failures.length} failed)` : '';
      if (mode === 'replace') {
        setSuccessMsg(`Replace all — removed ${deleted}, created ${created} location${created === 1 ? '' : 's'}${failHint}.`);
      } else if (mode === 'update') {
        setSuccessMsg(`Updated ${updated} matching location${updated === 1 ? '' : 's'}${failHint}.`);
      } else if (mode === 'upsert') {
        setSuccessMsg(`Upserted locations — updated ${updated}, created ${created}${failHint}.`);
      } else {
        setSuccessMsg(`Imported ${created} location${created === 1 ? '' : 's'}${failHint}.`);
      }
      await invalidateList();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || err.message || 'Failed to import locations.');
      throw err;
    }
  };

  return (
    <PageShell fill className="tables-page--dynamic">
      {/* Page Header */}
      <PageHeading
        title="Location DB"
        subtitle="Manage center location master records."
        actions={
          canConfigure ? (
            <IconButton label="Field builder (admin)" onClick={openManageFields}>
              <SlidersHorizontal size={16} strokeWidth={2} />
            </IconButton>
          ) : null
        }
      />

      {/* Main Location DB Table */}
      <div style={{ flex: 1, minHeight: 0, width: '100%', display: 'flex', flexDirection: 'column' }}>
        {showSkeleton ? (
          <TableSkeleton isDarkMode={isDarkMode} columns={Math.max(4, customFields.length || 5)} />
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
            <p style={{ margin: 0, fontWeight: 600, color: 'var(--text-primary, #030712)' }}>No location fields yet</p>
            <p style={{ margin: '6px 0 0', fontSize: '13px' }}>
              {canConfigure
                ? 'Add the columns this table needs, one at a time or many at once.'
                : 'An administrator needs to create the location fields first.'}
            </p>
            {canConfigure && (
              <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap', marginTop: '18px' }}>
                <Button variant="primary" icon={<Plus size={16} />} onClick={openAddField}>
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
            key={`locations_layout_${layoutEpoch}_${configVersion}_${customFields.map((f) => f.key).join(',')}`}
            tableId={TABLE_IDS.LOCATIONS}
            shareState={false}
            initialColumns={columns}
            initialRows={rows}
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

      <ExamFieldBuilder
        open={manageFieldsOpen}
        fields={customFields}
        startWithNewField={manageStartNew}
        onClose={() => { setManageFieldsOpen(false); setManageStartNew(false); }}
        onChange={persistFields}
        title="Location fields"
        reservedKeys={RESERVED_LOCATION_KEYS}
        allowUnique
        deleteConfirm={(f) =>
          FIXED_LOCATION_KEYS.includes(f.key)
            ? `“${f.label}” is a fixed Location DB column and cannot be deleted.`
            : `Delete field "${f.label}"? Its column and all location data stored in it will be permanently removed.`
        }
        lockedKeys={FIXED_LOCATION_KEYS}
        bulkModalProps={{
          title: 'Bulk add / edit location fields',
          labelPlaceholder: 'e.g. Pin code',
          keyPlaceholder: 'pin_code',
        }}
      />

      {bulkFieldsOpen && (
        <BulkFieldsModal
          title="Bulk add / edit location fields"
          labelPlaceholder="e.g. Pin code"
          keyPlaceholder="pin_code"
          fields={customFields}
          reservedKeys={RESERVED_LOCATION_KEYS}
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

export default LocationsPage;
