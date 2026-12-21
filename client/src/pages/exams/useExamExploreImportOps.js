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
  aadhaarEntriesError,
  applyAadhaarStatusToPatch,
  sanitizeAadhaarEntries,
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
  bulkUpdateExamRows,
} from './examTableApi';
import { resolveAssigneeFieldsForImport } from './resolveAssigneeImport';
import { isFromExamField, isLinkedField, isTableSourceField } from './tableLookupApi';
import { hasDateShiftTemplate } from './dateShiftsConfig';
import { isCombinedField } from './examCombinedFields';
import { isSummaryField } from './examSummaryFields';
import { tableFeaturesFor } from './examExploreFeatures';
import {
  UNIQUE_COMPOSITE_MATCH_KEY,
  normalizeUniqueRowKeys,
  uniqueRowComposite,
} from './examUniqueRows';

/**
 * @param {object} deps
 * @param {string}   deps.examId
 * @param {string}   deps.view
 * @param {object[]} deps.fields
 * @param {object[]} deps.createFields
 * @param {boolean}  [deps.uniqueImportActive]
 * @param {string[]} [deps.uniqueRowKeys]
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
  uniqueImportActive = false,
  uniqueRowKeys = [],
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
    const uniqueKeys = normalizeUniqueRowKeys(uniqueRowKeys);
    const useUniqueComposite =
      Boolean(uniqueImportActive) &&
      uniqueKeys.length > 0 &&
      matchKey === UNIQUE_COMPOSITE_MATCH_KEY;
    const matchKeyList = useUniqueComposite
      ? uniqueKeys
      : matchKey && matchKey !== UNIQUE_COMPOSITE_MATCH_KEY
        ? [matchKey]
        : [];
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
    // Shared Unique keys (State/City/Vendor) are match-only — capture for join, never write.
    const matchCaptureFields = (fields || []).filter(
      (f) => f?.key && matchKeyList.includes(f.key) && !importable.some((x) => x.key === f.key),
    );
    const parseFields = [...importable, ...matchCaptureFields];
    const byKey = new Map(parseFields.map((f) => [String(f.key).trim().toLowerCase(), f]));
    const byLabel = new Map(parseFields.map((f) => [String(f.label || f.key).trim().toLowerCase(), f]));
    const byToken = new Map();
    parseFields.forEach((f) => {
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

    const importableKeySet = new Set(importable.map((f) => f.key));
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
        if (!Object.keys(values).length) return null;
        const aadhaarError = aadhaarEntriesError(fields, values);
        if (aadhaarError) throw new Error(aadhaarError);
        return applyAadhaarStatusToPatch(fields, {}, sanitizeAadhaarEntries(fields, values));
      })
      .filter(Boolean);

    if (!prepared.length) throw new Error('CSV columns did not match any field of this list');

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

    // Build id → match values. Unique-import (Op/Guard) joins on State·City·Vendor composite.
    const byIdValues = new Map();
    const keysForIndex = matchKeyList.length
      ? matchKeyList
      : matchKey && matchKey !== UNIQUE_COMPOSITE_MATCH_KEY
        ? [matchKey]
        : [];
    for (const key of keysForIndex) {
      const matchRes = await listExamRowMatchIndex(examId, key, view);
      const matchRows = Array.isArray(matchRes?.rows) ? matchRes.rows : [];
      matchRows.forEach((r) => {
        const id = String(r?.id || '');
        if (!id) return;
        if (!byIdValues.has(id)) byIdValues.set(id, {});
        byIdValues.get(id)[key] = r?.value;
      });
    }

    const lookup = new Map(); // match token → row id[] (all Unique siblings share one token)
    byIdValues.forEach((vals, id) => {
      const token = useUniqueComposite
        ? uniqueRowComposite(vals, uniqueKeys)
        : norm(vals[keysForIndex[0]]);
      if (!token) return;
      if (!lookup.has(token)) lookup.set(token, []);
      lookup.get(token).push(id);
    });

    const stripMatchOnly = (values) => {
      const out = {};
      Object.entries(values || {}).forEach(([k, v]) => {
        if (!importableKeySet.has(k)) return;
        out[k] = v;
      });
      return out;
    };

    /** One entry per pasted match — Unique groups may expand to many center ids. */
    const updateGroups = [];
    const toCreate = [];
    let skippedNoMatch = 0;
    workRows.forEach((values) => {
      const token = useUniqueComposite
        ? uniqueRowComposite(values, uniqueKeys)
        : norm(values[keysForIndex[0] || matchKey]);
      // Skip rows with an empty match key — nothing reliable to join on.
      if (!token) return;
      const ids = lookup.get(token);
      const writeValues = stripMatchOnly(values);
      if (ids?.length) {
        updateGroups.push({ ids: ids.map(String), values: writeValues });
      } else if (mode === 'upsert') {
        // Unique-import keys (State·City·Vendor) are match-only / shared — creating
        // without them piles orphan centers into a blank rollup row. Skip instead.
        if (useUniqueComposite) {
          skippedNoMatch += 1;
          return;
        }
        toCreate.push(writeValues);
      }
    });

    if (mode === 'update' && !updateGroups.length) {
      const label = useUniqueComposite
        ? uniqueKeys.join(' · ')
        : matchKey;
      throw new Error(`No existing rows matched on "${label}". Nothing was updated.`);
    }

    // Progress tracks pasted groups (143), not every sibling center (2,933).
    const totalGroups = updateGroups.length + toCreate.length;
    let groupsDone = 0;
    const reportGroupProgress = () => {
      handlers?.onProgress?.(
        Math.min(groupsDone, Math.max(totalGroups, 1)),
        Math.max(totalGroups, 1),
      );
    };

    const BATCH_SIZE = 200;

    if (useUniqueComposite) {
      // Same patch for every center in the State·City·Vendor group — one progress step per paste row.
      for (const group of updateGroups) {
        const ids = (group.ids || []).filter(Boolean);
        const values = group.values || {};
        if (!ids.length || !Object.keys(values).length) {
          groupsDone += 1;
          reportGroupProgress();
          continue;
        }
        try {
          for (let i = 0; i < ids.length; i += BATCH_SIZE) {
            const chunk = ids.slice(i, i + BATCH_SIZE);
            const res = await bulkUpdateExamRows(examId, { ids: chunk, values, view });
            updated += Number(res?.updated) || chunk.length;
          }
        } catch (err) {
          for (const id of ids) {
            try {
              await updateExamRow(examId, id, values, view);
              updated += 1;
            } catch (subErr) {
              failures.push(`${id}: ${apiErrorMessage(subErr, 'could not be updated')}`);
            }
          }
        }
        groupsDone += 1;
        reportGroupProgress();
      }
    } else {
      const toUpdate = updateGroups.flatMap((g) =>
        (g.ids || []).map((id) => ({ id, values: g.values })),
      );
      const totalWork = toUpdate.length + toCreate.length;
      let finished = 0;
      for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
        const batch = toUpdate
          .slice(i, i + BATCH_SIZE)
          .filter((item) => Object.keys(item.values || {}).length);
        if (!batch.length) {
          finished += Math.min(BATCH_SIZE, toUpdate.length - i);
          handlers?.onProgress?.(Math.min(finished, totalWork), Math.max(totalWork, 1));
          continue;
        }
        try {
          const res = await updateExamRowsBulkIndividual(examId, batch, view);
          updated += res?.updated ?? batch.length;
        } catch (err) {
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
      groupsDone = updateGroups.length;
    }

    await createBatches(toCreate);
    groupsDone = totalGroups;
    reportGroupProgress();
    await loadRows();

    if (updated === 0 && created === 0) {
      const skipHint = skippedNoMatch
        ? `${skippedNoMatch} pasted row${skippedNoMatch === 1 ? '' : 's'} did not match any State · City · Vendor group.`
        : '';
      throw new Error(`Nothing was saved. ${skipHint || failures[0] || ''}`.trim());
    }
    const parts = [];
    if (updated) {
      parts.push(
        useUniqueComposite
          ? `updated ${updateGroups.length} group${updateGroups.length === 1 ? '' : 's'} (${updated.toLocaleString()} centers)`
          : `updated ${updated}`,
      );
    }
    if (created) parts.push(`added ${created}`);
    if (skippedNoMatch) {
      parts.push(
        `skipped ${skippedNoMatch} unmatched (Unique import does not create blank groups)`,
      );
    }
    setMessage(
      failures.length
        ? `${parts.join(', ')} (${failures.length} failed — ${failures[0]})`
        : parts.join(', '),
    );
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
