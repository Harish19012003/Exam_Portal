/**
 * useExamExploreImportOps
 * ───────────────────────
 * Extracted from useExamExploreRowOps.
 *
 * Owns import, Exam Day refresh, Calling sync, and Calling expand-mode handlers.
 * Also owns importingExamDay, syncingCalling, and callingSyncJob progress state.
 *
 * No business logic was changed — this is a pure move from useExamExploreRowOps.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  CALLING_EXPAND_MODES,
  CALLING_LABEL_MODES,
  DEFAULT_EXAM_VIEW,
  isOwnRowSetView,
  isSharedImportedField,
  normalizeCallingExpand,
  normalizeCallingLabel,
} from '@exam-view/shared';
import { queryKeys } from '../../api/queryKeys';
import {
  apiErrorMessage,
  createExamRowsBulk,
  deleteExamRows,
  listExamRowMatchIndex,
  listExamRows,
  saveExamTableConfig,
  syncCallingRows,
  updateExamRow,
  updateExamRowsBulkIndividual,
} from './examTableApi';
import { resolveAssigneeFieldsForImport } from './resolveAssigneeImport';
import { isFromExamField, isLinkedField, isTableSourceField } from './tableLookupApi';
import { hasDateShiftTemplate } from './dateShiftsConfig';
import { isCombinedField } from './examCombinedFields';
import { isSummaryField } from './examSummaryFields';
import { tableFeaturesFor } from './examExploreFeatures';

/**
 * @param {object} deps
 * @param {string}   deps.examId
 * @param {string}   deps.view
 * @param {object[]} deps.fields
 * @param {object[]} deps.createFields
 * @param {boolean}  deps.callingLive
 * @param {object}   deps.callingExpand
 * @param {object}   deps.callingLabel
 * @param {boolean}  deps.examDayLive
 * @param {object}   deps.centerListDateShifts
 * @param {object}   deps.features
 * @param {string}   deps.rowsSearch
 * @param {object}   deps.rowsFilters
 * @param {Function} deps.setMessage
 * @param {Function} deps.setFeatures
 * @param {Function} deps.setFeaturesDirty
 * @param {object}   deps.lastSavedFeaturesRef
 * @param {Function} deps.invalidateRows
 * @param {Function} deps.loadRows
 * @param {object}   deps.queryClient
 */
export function useExamExploreImportOps({
  examId,
  view,
  fields,
  createFields,
  callingLive,
  callingExpand,
  callingLabel,
  examDayLive,
  centerListDateShifts,
  features,
  rowsSearch,
  rowsFilters,
  setMessage,
  setFeatures,
  setFeaturesDirty,
  lastSavedFeaturesRef,
  invalidateRows,
  loadRows,
  queryClient,
}) {
  const [importingExamDay, setImportingExamDay] = useState(false);
  const [syncingCalling, setSyncingCalling] = useState(false);
  /** { status, progress, detail, created, updated, hidden, centersProcessed, centersTotal } */
  const [callingSyncJob, setCallingSyncJob] = useState(null);

  /* ══════════════════════════════════════════════════════════════════
   * handleRefreshExamDayView
   * ═══════════════════════════════════════════════════════════════ */
  /** Exam Day is a live Center-list view — refresh reloads shared centers + expand. */
  const handleRefreshExamDayView = useCallback(async () => {
    if (!examDayLive || !examId) return;
    setImportingExamDay(true);
    try {
      await Promise.all([
        loadRows(),
        queryClient.invalidateQueries({ queryKey: queryKeys.exams.table(examId, DEFAULT_EXAM_VIEW) }),
      ]);
      setMessage(
        hasDateShiftTemplate(centerListDateShifts)
          ? 'Exam Day refreshed from Center list (live view)'
          : 'Add exam dates on Center list (Date shifts) to see Exam Day rows.',
      );
    } catch (err) {
      setMessage(apiErrorMessage(err, 'Could not refresh Exam Day'));
    } finally {
      setImportingExamDay(false);
    }
  }, [examDayLive, examId, loadRows, centerListDateShifts, queryClient, setMessage]);

  /* ══════════════════════════════════════════════════════════════════
   * handleSyncCalling
   * ═══════════════════════════════════════════════════════════════ */
  /** Expand / soft-hide Calling rows — chunked sync with progress popup. */
  const handleSyncCalling = useCallback(async () => {
    if (!callingLive || !examId || syncingCalling) return;
    setSyncingCalling(true);
    setCallingSyncJob({
      status: 'running',
      progress: 0,
      detail: 'Preparing…',
      created: 0,
      updated: 0,
      hidden: 0,
      centersProcessed: 0,
      centersTotal: 0,
    });
    try {
      const nextFeatures = tableFeaturesFor({
        ...(features || {}),
        callingExpand,
        callingLabel,
      });
      const dirty =
        JSON.stringify(nextFeatures.callingExpand) !== JSON.stringify(features?.callingExpand) ||
        JSON.stringify(nextFeatures.callingLabel) !== JSON.stringify(features?.callingLabel);
      if (dirty) {
        await saveExamTableConfig(examId, {
          fields,
          features: nextFeatures,
          view,
        });
        setFeatures(nextFeatures);
        lastSavedFeaturesRef.current = nextFeatures;
        setFeaturesDirty(false);
        queryClient.setQueryData(queryKeys.exams.table(examId, view), (prev) =>
          prev ? { ...prev, features: nextFeatures } : prev,
        );
      }

      const batchSize = 200;
      const runPass = async (passLabel = '', priorPlan = null) => {
        let offset = 0;
        let totals = { created: 0, updated: 0, hidden: 0 };
        let last = null;
        let done = false;
        let plan = priorPlan;
        while (!done) {
          const result = await syncCallingRows(examId, {
            centerOffset: offset,
            centerLimit: batchSize,
          });
          last = result;
          if (result?.expectedRows != null) {
            plan = {
              expectedRows: Number(result.expectedRows) || 0,
              actualBefore: Number(result.actualBefore) || 0,
              needCreate: Number(result.needCreate) || 0,
            };
          }
          totals = {
            created: totals.created + (Number(result?.created) || 0),
            updated: totals.updated + (Number(result?.updated) || 0),
            hidden: totals.hidden + (Number(result?.hidden) || 0),
          };
          const centersTotal = Number(result?.centersTotal) || 0;
          const centersProcessed = Number(result?.centersProcessed) || 0;
          const progress = Number(result?.progress) || 0;
          const expected = plan?.expectedRows || 0;
          const need = plan?.needCreate || 0;
          const rowPlan =
            expected > 0
              ? need > 0
                ? ` · target ${expected.toLocaleString()} rows · need ${need.toLocaleString()} new · +${totals.created.toLocaleString()} created`
                : ` · target ${expected.toLocaleString()} rows · +${totals.created.toLocaleString()} created`
              : ` · +${totals.created.toLocaleString()} created · ${totals.updated} updated`;
          setCallingSyncJob({
            status: 'running',
            progress,
            detail:
              centersTotal > 0
                ? `${passLabel}Centers ${centersProcessed.toLocaleString()} / ${centersTotal.toLocaleString()}${rowPlan}`
                : `${passLabel}Syncing…`,
            created: totals.created,
            updated: totals.updated,
            hidden: totals.hidden,
            centersProcessed,
            centersTotal,
            expectedRows: expected || null,
            actualBefore: plan?.actualBefore ?? null,
            needCreate: need || null,
            verify: result?.verify || null,
          });
          done = Boolean(result?.done) || result?.nextOffset == null;
          if (!done) offset = Number(result.nextOffset) || offset + batchSize;
        }
        return { last, totals, plan };
      };

      let { last, totals, plan } = await runPass();
      // If the completeness check finds missing slots, run one automatic repair pass.
      const firstVerify = last?.verify;
      if (firstVerify && !firstVerify.ok && Number(firstVerify.missing) > 0) {
        setCallingSyncJob({
          status: 'running',
          progress: 0,
          detail: `Missing ${Number(firstVerify.missing).toLocaleString()} rows — repair pass…`,
          created: totals.created,
          updated: totals.updated,
          hidden: totals.hidden,
          centersProcessed: 0,
          centersTotal: Number(last?.centersTotal) || 0,
          expectedRows: plan?.expectedRows ?? firstVerify.expected ?? null,
          needCreate: Number(firstVerify.missing) || null,
          verify: firstVerify,
        });
        const repaired = await runPass('Repair · ', plan);
        last = repaired.last;
        plan = repaired.plan || plan;
        totals = {
          created: totals.created + repaired.totals.created,
          updated: totals.updated + repaired.totals.updated,
          hidden: totals.hidden + repaired.totals.hidden,
        };
      }

      await loadRows();
      const modeLabel =
        last?.mode === CALLING_EXPAND_MODES.PER_SHIFT
          ? 'per shift'
          : last?.mode === CALLING_EXPAND_MODES.CATEGORY_COUNTS
            ? 'category counts'
            : 'Max Day N';
      const verify = last?.verify || null;
      const incomplete = Boolean(verify && !verify.ok && Number(verify.missing) > 0);
      const expected =
        Number(verify?.expected) || Number(plan?.expectedRows) || 0;
      const verifyDetail = verify
        ? incomplete
          ? ` · expected ${Number(verify.expected).toLocaleString()}, got ${Number(verify.actual).toLocaleString()} (missing ${Number(verify.missing).toLocaleString()})`
          : ` · ${Number(verify.actual).toLocaleString()} / ${expected.toLocaleString()} rows verified`
        : expected
          ? ` · target ${expected.toLocaleString()} rows`
          : '';
      setCallingSyncJob({
        status: incomplete ? 'incomplete' : 'success',
        progress: 100,
        detail: `${modeLabel}: +${totals.created} created · ${totals.updated} updated · ${totals.hidden} hidden${verifyDetail}`,
        created: totals.created,
        updated: totals.updated,
        hidden: totals.hidden,
        centersProcessed: last?.centersProcessed || 0,
        centersTotal: last?.centersTotal || 0,
        expectedRows: expected || null,
        needCreate: plan?.needCreate ?? verify?.missing ?? null,
        verify,
      });
      setMessage(
        incomplete
          ? `Calling sync incomplete: missing ${Number(verify.missing).toLocaleString()} of ${Number(verify.expected).toLocaleString()} rows. Run Sync again.`
          : `Calling synced (${modeLabel}): +${totals.created} created · ${totals.updated} updated · ${totals.hidden} hidden${verifyDetail}`,
      );
    } catch (err) {
      const msg = apiErrorMessage(err, 'Could not sync Op/Guard Calling from Center list');
      setCallingSyncJob({
        status: 'error',
        progress: 0,
        detail: msg,
        created: 0,
        updated: 0,
        hidden: 0,
        centersProcessed: 0,
        centersTotal: 0,
      });
      setMessage(msg);
    } finally {
      setSyncingCalling(false);
    }
  }, [
    callingLive,
    examId,
    syncingCalling,
    callingExpand,
    callingLabel,
    features,
    fields,
    view,
    loadRows,
    queryClient,
    setFeatures,
    setFeaturesDirty,
    lastSavedFeaturesRef,
    setMessage,
  ]);

  /* ══════════════════════════════════════════════════════════════════
   * handleCallingExpandModeChange
   * ═══════════════════════════════════════════════════════════════ */
  const handleCallingExpandModeChange = useCallback(
    async (mode) => {
      if (!callingLive || !examId) return;
      let nextMode = CALLING_EXPAND_MODES.MAX_DAY_N;
      if (mode === CALLING_EXPAND_MODES.PER_SHIFT) nextMode = CALLING_EXPAND_MODES.PER_SHIFT;
      else if (mode === CALLING_EXPAND_MODES.CATEGORY_COUNTS) {
        nextMode = CALLING_EXPAND_MODES.CATEGORY_COUNTS;
      }
      const nextExpand = normalizeCallingExpand({
        ...callingExpand,
        mode: nextMode,
      });
      let nextLabel = callingLabel;
      if (
        nextMode === CALLING_EXPAND_MODES.CATEGORY_COUNTS &&
        callingLabel.mode === CALLING_LABEL_MODES.NONE
      ) {
        nextLabel = normalizeCallingLabel({
          ...callingLabel,
          mode: CALLING_LABEL_MODES.CATEGORY_HEAD,
        });
      }
      const nextFeatures = tableFeaturesFor({
        ...(features || {}),
        callingExpand: nextExpand,
        callingLabel: nextLabel,
      });
      setFeatures(nextFeatures);
      setFeaturesDirty(true);
      try {
        await saveExamTableConfig(examId, {
          fields,
          features: nextFeatures,
          view,
        });
        lastSavedFeaturesRef.current = nextFeatures;
        setFeaturesDirty(false);
        queryClient.setQueryData(queryKeys.exams.table(examId, view), (prev) =>
          prev ? { ...prev, features: nextFeatures } : prev,
        );
        const msg =
          nextExpand.mode === CALLING_EXPAND_MODES.PER_SHIFT
            ? 'Per shift'
            : nextExpand.mode === CALLING_EXPAND_MODES.CATEGORY_COUNTS
              ? 'Category counts'
              : 'Max Day N';
        setMessage(`Calling expand set to ${msg} — run Sync from Center list`);
      } catch (err) {
        setMessage(apiErrorMessage(err, 'Could not save Calling expand mode'));
      }
    },
    [
      callingLive,
      examId,
      callingExpand,
      callingLabel,
      features,
      fields,
      view,
      queryClient,
      setFeatures,
      setFeaturesDirty,
      lastSavedFeaturesRef,
      setMessage,
    ],
  );

  /* ══════════════════════════════════════════════════════════════════
   * handleImportRows
   * ═══════════════════════════════════════════════════════════════ */
  /** CSV / paste import: add, update / upsert by key, or replace all with incoming. */
  const handleImportRows = async (csvRows, handlers) => {
    const mode = handlers?.mode || 'add';
    const matchKey = String(handlers?.matchKey || '').trim();
    // Full tab fields so Center Code, materials (TAB/FPS/…), shifts all save on Upsert.
    // createFields alone can omit columns that still appear in the paste grid.
    const ownRowSet = isOwnRowSetView(view);
    const importable = (fields || []).filter((f) => {
      if (!f?.key) return false;
      if (f.autoFill && f.autoFill !== 'none') return false;
      if (f.dataType === 'formula' || f.dataType === 'composite') return false;
      if (isLinkedField(f) || isFromExamField(f) || isTableSourceField(f)) return false;
      if (isCombinedField(f) || isSummaryField(f)) return false;
      if (!ownRowSet && isSharedImportedField(f)) return false;
      const kind = String(f.dateShift?.kind || '');
      if (kind === 'summary' || kind === 'allDay') return false;
      return true;
    });
    const byKey = new Map(importable.map((f) => [String(f.key).trim().toLowerCase(), f]));
    const byLabel = new Map(importable.map((f) => [String(f.label || f.key).trim().toLowerCase(), f]));
    const byToken = new Map();
    importable.forEach((f) => {
      const token = String(f.label || f.key || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
      if (token && !byToken.has(token)) byToken.set(token, f);
      const keyToken = String(f.key || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
      if (keyToken && !byToken.has(keyToken)) byToken.set(keyToken, f);
    });

    const resolveImportField = (header) => {
      const h = String(header || '').trim().toLowerCase();
      if (!h) return null;
      const token = h.replace(/[^a-z0-9]+/g, '');
      return byKey.get(h) || byLabel.get(h) || (token ? byToken.get(token) : null) || null;
    };

    const prepared = (Array.isArray(csvRows) ? csvRows : [])
      .map((row) => {
        const values = {};
        Object.entries(row || {}).forEach(([header, raw]) => {
          const field = resolveImportField(header);
          // Keep numeric 0; only skip blank strings / null.
          if (!field || raw == null || raw === '') return;
          const multi =
            field.dataType === 'tags' ||
            field.dataType === 'multiselect' ||
            (field.optionsSource !== 'userTags' && field.allowMultiple);
          values[field.key] =
            multi && typeof raw === 'string'
              ? raw.split(',').map((x) => x.trim()).filter(Boolean)
              : raw;
        });
        return Object.keys(values).length ? values : null;
      })
      .filter(Boolean);

    if (!prepared.length) throw new Error('CSV columns did not match any field of this center list');

    // People columns (user tags): resolve pasted user codes / emails / names → user ids.
    // Codes alone are enough (e.g. AAD5005), including chip text like "Aadarsh · AAD5005".
    const resolvedImport = await resolveAssigneeFieldsForImport(prepared, importable);
    const workRows = resolvedImport.rows;
    const norm = (v) => String(v ?? '').trim().toLowerCase();
    // Unmatched codes are skips (field left as-is); unknown names stay as soft failures in the toast.
    const failures = [
      ...(resolvedImport.failures || []),
      ...(resolvedImport.skipped || []),
    ];
    let created = 0;
    let updated = 0;
    let deleted = 0;
    const totalIncoming = workRows.length;

    const createBatches = async (rowsToCreate) => {
      if (!rowsToCreate.length) return;
      const { importRowsInChunks } = await import('../../components/DynamicTable/export/parseImportInWorker');
      await importRowsInChunks(
        rowsToCreate,
        async (batch, { offset }) => {
          try {
            const res = await createExamRowsBulk(examId, batch, view);
            created += res?.created ?? 0;
            (res?.failures || []).forEach((f) =>
              failures.push(`row ${offset + f.index + 1}: ${f.message}`),
            );
          } catch (err) {
            failures.push(
              `rows ${offset + 1}-${offset + batch.length}: ${apiErrorMessage(err, 'could not be saved')}`,
            );
          }
        },
        {
          chunkSize: 200,
          // `done` is already cumulative rows sent — don't also add created/updated.
          onProgress: (done) =>
            handlers?.onProgress?.(Math.min(done + updated, totalIncoming), totalIncoming),
        },
      );
    };

    if (mode === 'replace') {
      // One Mongo delete for the whole exam tab — no paging every existing id first.
      handlers?.onProgress?.(0, totalIncoming);
      try {
        const wipe = await deleteExamRows(examId, { all: true, view });
        deleted = Number(wipe?.deleted) || 0;
      } catch (err) {
        throw new Error(
          `Could not clear existing rows: ${apiErrorMessage(err, 'delete failed')}`,
        );
      }
      await createBatches(workRows);
      await loadRows();
      if (created === 0 && totalIncoming > 0) {
        throw new Error(`Existing rows were cleared (${deleted}), but nothing was imported. ${failures[0] || ''}`.trim());
      }
      setMessage(
        failures.length
          ? `Replaced all — removed ${deleted}, imported ${created} of ${totalIncoming}. ${failures.length} failed (${failures[0]})`
          : `Replaced all — removed ${deleted}, imported ${created} center${created === 1 ? '' : 's'}`,
      );
      return;
    }

    if (mode === 'add' || !matchKey) {
      await createBatches(workRows);
      await loadRows();
      if (created === 0) throw new Error(`Nothing was imported. ${failures[0] || ''}`.trim());
      setMessage(
        failures.length
          ? `Imported ${created} of ${totalIncoming} centers. ${failures.length} failed (${failures[0]})`
          : `Imported ${created} center${created === 1 ? '' : 's'}`,
      );
      return;
    }

    // Slim match index (id + one column) — not a full-table download.
    const matchRes = await listExamRowMatchIndex(examId, matchKey, view);
    const matchRows = Array.isArray(matchRes?.rows) ? matchRes.rows : [];

    const lookup = new Map();
    matchRows.forEach((r) => {
      const v = norm(r?.value);
      if (!v || lookup.has(v)) return;
      lookup.set(v, String(r.id));
    });

    const toUpdate = [];
    const toCreate = [];
    workRows.forEach((values) => {
      const v = norm(values[matchKey]);
      // Skip rows with an empty match key — nothing reliable to join on.
      if (!v) return;
      const id = lookup.get(v);
      if (id) toUpdate.push({ id, values });
      else if (mode === 'upsert') toCreate.push(values);
    });

    if (mode === 'update' && !toUpdate.length) {
      throw new Error(`No existing rows matched on "${matchKey}". Nothing was updated.`);
    }

    const totalWork = toUpdate.length + toCreate.length;
    let finished = 0;
    const bump = () => {
      finished += 1;
      handlers?.onProgress?.(finished, Math.max(totalWork, 1));
    };

    // Batch updates in chunks of 200 for high speed and minimal backend load
    const BATCH_SIZE = 200;
    for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
      const batch = toUpdate.slice(i, i + BATCH_SIZE);
      try {
        const res = await updateExamRowsBulkIndividual(examId, batch, view);
        updated += res?.updated ?? batch.length;
      } catch (err) {
        // Fallback to per-row updates if batch endpoint encounters an error
        for (const item of batch) {
          try {
            await updateExamRow(examId, item.id, item.values, view);
            updated += 1;
          } catch (subErr) {
            failures.push(`${item.id}: ${apiErrorMessage(subErr, 'could not be updated')}`);
          }
        }
      } finally {
        finished += batch.length;
        handlers?.onProgress?.(Math.min(finished, totalWork), Math.max(totalWork, 1));
      }
    }

    await createBatches(toCreate);
    await loadRows();

    if (updated === 0 && created === 0) {
      throw new Error(`Nothing was saved. ${failures[0] || ''}`.trim());
    }
    const parts = [];
    if (updated) parts.push(`updated ${updated}`);
    if (created) parts.push(`added ${created}`);
    setMessage(
      failures.length
        ? `${parts.join(', ')} (${failures.length} failed — ${failures[0]})`
        : parts.join(', '),
    );

    void bump; // bump is used inside BATCH_SIZE loop — silence unused-var lint
  };

  /* ══════════════════════════════════════════════════════════════════
   * Auto-dismiss effects
   * ═══════════════════════════════════════════════════════════════ */
  useEffect(() => {
    if (!callingSyncJob || callingSyncJob.status === 'running') return undefined;
    const t = window.setTimeout(
      () => setCallingSyncJob(null),
      callingSyncJob.status === 'success'
        ? 5000
        : callingSyncJob.status === 'incomplete'
          ? 12000
          : 8000,
    );
    return () => window.clearTimeout(t);
  }, [callingSyncJob]);

  /* ══════════════════════════════════════════════════════════════════
   * Return
   * ═══════════════════════════════════════════════════════════════ */
  return {
    handleImportRows,
    handleRefreshExamDayView,
    handleSyncCalling,
    handleCallingExpandModeChange,
    importingExamDay,
    setImportingExamDay,
    syncingCalling,
    setSyncingCalling,
    callingSyncJob,
    setCallingSyncJob,
  };
}
