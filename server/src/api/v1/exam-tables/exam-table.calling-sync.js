import {
  CALLING_CENTER_ROW_ID_KEY,
  CALLING_DATE_ID_KEY,
  CALLING_EXPAND_MODES,
  CALLING_HIDDEN_KEY,
  DEFAULT_EXAM_VIEW,
  OPERATOR_GUARD_CALLING_VIEW,
  callingNaturalKeyFromValues,
  planCallingTargetsForCenterRow,
  resolveCallingExpandForLabel,
  resolveCallingLabelConfig,
} from '@exam-view/shared';
import * as repo from './exam-table.repository.js';
import * as callingRepo from './exam-calling.repository.js';
import * as presetRepo from '../exam-presets/exam-preset.repository.js';
import { withMeta, requireTable, validationError } from './exam-table.service.shared.js';
import { writableViewFields } from './exam-table.writable-fields.js';
import { invalidateExamTableCache } from './exam-table.cache.js';
import { collectCallingLiveKeys } from './exam-table.calling-live.js';
import { getEm } from '../../../database/connection.js';
import { Exam } from '../../../database/entities/index.js';

export const syncCallingRows = (examId, userId, options = {}) =>
  withMeta(async () => {
    const table = await requireTable(examId);
    const callingView = OPERATOR_GUARD_CALLING_VIEW;
    const callingFields = await repo.listFields(table.id, callingView);
    if (!callingFields.length) {
      throw validationError('Add Op/Guard Calling columns before syncing from Center list');
    }

    const configs = table.viewConfigs || {};
    const callingFeatures = configs[callingView]?.features || null;
    const em = getEm();
    const exam = await em.findOne(Exam, { _id: String(examId) }, { fields: ['values'] });
    const serviceValue = String(exam?.values?.service || '').trim();
    const callingPreset = serviceValue
      ? await presetRepo.findByServiceAndView(serviceValue, callingView)
      : null;
    const label = resolveCallingLabelConfig(
      callingFeatures?.callingLabel,
      callingPreset?.features?.callingLabel,
    );
    const expand = resolveCallingExpandForLabel(
      callingFeatures?.callingExpand ?? callingPreset?.features?.callingExpand,
      label,
    );
    const centerFeatures =
      configs[DEFAULT_EXAM_VIEW]?.features ?? table.features ?? null;
    const dateShifts = centerFeatures?.dateShifts || null;
    if (!dateShifts || !Array.isArray(dateShifts.dates) || !dateShifts.dates.length) {
      throw validationError(
        'Center list has no exam dates configured (Date shifts). Configure dates before syncing Calling.',
      );
    }
    if (
      expand.mode === CALLING_EXPAND_MODES.CATEGORY_COUNTS &&
      (!Array.isArray(label.categories) || !label.categories.length)
    ) {
      throw validationError(
        'Category expand needs Calling label categories (Male / Female / Baggage…). Configure them on the Calling preset.',
      );
    }

    const centerOffset = Math.max(0, Number(options.centerOffset) || 0);
    const centerLimit = Math.min(
      200,
      Math.max(1, Number(options.centerLimit) || 200),
    );
    const isFirstBatch = centerOffset === 0;

    let legacy = { migrated: 0, deleted: 0 };
    let sortBackfilled = 0;
    /** Plan total + gap — computed once on the first batch for the progress UI. */
    let expectedRows = null;
    let actualBefore = null;
    let needCreate = null;
    if (isFirstBatch) {
      legacy = await callingRepo.migrateLegacyFromExamRows(
        examId,
        callingFields,
        userId,
      );
      await callingRepo.purgeLegacyCallingRowView();
      // One-shot: fill sort_center_code so list order works before every row is re-synced.
      sortBackfilled = await callingRepo.backfillSortCenterCodes(examId);
    }

    const centerFields = await repo.listFields(table.id, DEFAULT_EXAM_VIEW);
    const centersTotal = await repo.countRowsForView(table.id, DEFAULT_EXAM_VIEW);

    if (isFirstBatch && centersTotal > 0) {
      const allCentersForPlan = await repo.listAllRowValuesForView(
        table.id,
        centerFields,
        DEFAULT_EXAM_VIEW,
      );
      expectedRows = 0;
      allCentersForPlan.forEach((centerRow) => {
        expectedRows += planCallingTargetsForCenterRow({
          centerRow,
          centerFields,
          dateShiftsConfig: dateShifts,
          callingExpand: expand,
          callingLabel: label,
        }).length;
      });
      actualBefore = await callingRepo.countVisible(examId);
      needCreate = Math.max(0, expectedRows - actualBefore);
    }
    const centerRows = await repo.listAllRowValuesForView(
      table.id,
      centerFields,
      DEFAULT_EXAM_VIEW,
      { offset: centerOffset, limit: centerLimit },
    );
    const centersProcessed = Math.min(centersTotal, centerOffset + centerRows.length);
    const isLastBatch = centersProcessed >= centersTotal;

    // Always scope create/update lookup to this chunk's centers.
    // (Previously the last batch loaded every Calling row with a sorted find — that
    // hit Mongo's 32MB sort limit and aborted before the final ~141 centers synced.)
    const existingCalling = await callingRepo.listLiteByCenterRowIds(
      examId,
      callingFields,
      centerRows.map((r) => r.id),
    );

    const byKey = new Map();
    existingCalling.forEach((row) => {
      const key =
        row.naturalKey || callingNaturalKeyFromValues(row.values, expand.mode);
      if (key) byKey.set(key, row);
    });

    // Snapshot shared BCL/BOL (+ combined part) keys onto Calling rows at sync time.
    // List/get also live-overlay these from the linked Center row so the UI stays fresh.
    const liveKeys = collectCallingLiveKeys(callingFields);
    const copyFromCenter = (centerValues, targetValues) => {
      const out = { ...targetValues };
      const bag = centerValues && typeof centerValues === 'object' ? centerValues : {};
      liveKeys.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(bag, key)) out[key] = bag[key];
      });
      return out;
    };

    const valuesChanged = (prev, next) => {
      const a = prev && typeof prev === 'object' ? prev : {};
      const b = next && typeof next === 'object' ? next : {};
      const keys = new Set([...Object.keys(b)]);
      for (const key of keys) {
        if (JSON.stringify(a[key] ?? null) !== JSON.stringify(b[key] ?? null)) return true;
      }
      return false;
    };

    const desiredKeys = new Set();
    const managedCenterDates = new Set();
    const toCreate = [];
    const toUpdate = [];
    let hidden = 0;

    const writable = writableViewFields(callingFields, callingView);
    const writeFields = [...writable];
    if (
      label.targetKey &&
      !writeFields.some((f) => f.key === label.targetKey) &&
      callingFields.some((f) => f.key === label.targetKey)
    ) {
      writeFields.push(callingFields.find((f) => f.key === label.targetKey));
    }

    for (const centerRow of centerRows) {
      const centerValues =
        centerRow.values && typeof centerRow.values === 'object' ? centerRow.values : {};
      const targets = planCallingTargetsForCenterRow({
        centerRow,
        centerFields,
        dateShiftsConfig: dateShifts,
        callingExpand: expand,
        callingLabel: label,
      });

      (Array.isArray(dateShifts.dates) ? dateShifts.dates : []).forEach((d) => {
        const dateId = String(d?.id || '').trim();
        if (!dateId) return;
        managedCenterDates.add(`${String(centerRow.id)}::${dateId}`);
      });

      for (const target of targets) {
        desiredKeys.add(target.key);
        const merged = copyFromCenter(centerValues, target.values);
        const existing = byKey.get(target.key);
        if (!existing) {
          toCreate.push({ values: merged, naturalKey: target.key });
          continue;
        }
        const nextValues = { ...(existing.values || {}) };
        Object.entries(merged).forEach(([k, v]) => {
          nextValues[k] = v;
        });
        const wasHidden = Boolean(
          existing.hidden || existing.values?.[CALLING_HIDDEN_KEY],
        );
        if (merged[CALLING_HIDDEN_KEY] && !wasHidden) hidden += 1;
        if (
          !valuesChanged(existing.values, nextValues) &&
          wasHidden === Boolean(merged[CALLING_HIDDEN_KEY])
        ) {
          continue;
        }
        toUpdate.push({
          id: existing.id,
          values: nextValues,
          naturalKey: target.key,
        });
      }
    }

    // Soft-hide orphans only on the final batch (needs full desired set for all centers).
    let expectedVisible = null;
    if (isLastBatch && centersTotal > 0) {
      const allCenters = await repo.listAllRowValuesForView(
        table.id,
        centerFields,
        DEFAULT_EXAM_VIEW,
      );
      const allDesired = new Set();
      const allManaged = new Set();
      expectedVisible = 0;
      allCenters.forEach((centerRow) => {
        const targets = planCallingTargetsForCenterRow({
          centerRow,
          centerFields,
          dateShiftsConfig: dateShifts,
          callingExpand: expand,
          callingLabel: label,
        });
        expectedVisible += targets.length;
        targets.forEach((t) => allDesired.add(t.key));
        (Array.isArray(dateShifts.dates) ? dateShifts.dates : []).forEach((d) => {
          const dateId = String(d?.id || '').trim();
          if (!dateId) return;
          allManaged.add(`${String(centerRow.id)}::${dateId}`);
        });
      });

      // Unordered full load — sort is unnecessary for natural_key orphan checks.
      const allCalling = await callingRepo.listAllLite(examId, callingFields);
      for (const row of allCalling) {
        const bag = row.values || {};
        const centerRowId = String(
          row.centerRowId || bag[CALLING_CENTER_ROW_ID_KEY] || '',
        ).trim();
        const dateId = String(row.dateId || bag[CALLING_DATE_ID_KEY] || '').trim();
        if (!centerRowId || !dateId) continue;
        if (!allManaged.has(`${centerRowId}::${dateId}`)) continue;
        const key =
          row.naturalKey || callingNaturalKeyFromValues(bag, expand.mode);
        if (allDesired.has(key)) continue;
        if (row.hidden || bag[CALLING_HIDDEN_KEY] === true) continue;
        toUpdate.push({
          id: row.id,
          values: { ...bag, [CALLING_HIDDEN_KEY]: true },
          naturalKey: key,
        });
        hidden += 1;
      }
    }

    const created = toCreate.length
      ? await callingRepo.insertRowsChunked(examId, writeFields, toCreate, userId)
      : 0;
    const updated = toUpdate.length
      ? await callingRepo.updateRowsIndividual(examId, writeFields, toUpdate, userId)
      : 0;

    const progress =
      centersTotal <= 0
        ? 100
        : Math.min(100, Math.round((centersProcessed / centersTotal) * 100));

    // Per-chunk bump so UI refetch after a batch never reads a stale gen.
    await invalidateExamTableCache(examId);

    let verify = null;
    if (isLastBatch && expectedVisible != null) {
      const actualVisible = await callingRepo.countVisible(examId);
      const missing = Math.max(0, expectedVisible - actualVisible);
      verify = {
        expected: expectedVisible,
        actual: actualVisible,
        missing,
        ok: missing === 0,
      };
    }

    return {
      view: callingView,
      collection: 'exam_calling_rows',
      mode: expand.mode,
      labelMode: label.mode,
      labelTargetKey: label.targetKey,
      created,
      updated,
      hidden,
      legacyMigrated: legacy?.migrated || 0,
      legacyDeleted: legacy?.deleted || 0,
      sortBackfilled: sortBackfilled || 0,
      centersTotal,
      centersProcessed,
      centerOffset,
      centerLimit,
      nextOffset: isLastBatch ? null : centersProcessed,
      done: isLastBatch,
      progress,
      callingTotal: created,
      ...(expectedRows != null
        ? { expectedRows, actualBefore, needCreate }
        : {}),
      ...(verify ? { verify } : {}),
    };
  });

