import {
  CALLING_CENTER_ROW_ID_KEY,
  CALLING_DATE_ID_KEY,
  CALLING_EXPAND_MODES,
  CALLING_HIDDEN_KEY,
  DEFAULT_EXAM_VIEW,
  OPERATOR_GUARD_CALLING_VIEW,
  callingNaturalKeyFromValues,
  isSharedImportedField,
  normalizeCallingExpand,
  normalizeCallingLabel,
  planCallingTargetsForCenterRow,
  resolveCallingExpandForLabel,
} from '@exam-view/shared';
import * as repo from './exam-table.repository.js';
import * as callingRepo from './exam-calling.repository.js';
import { withMeta, requireTable, validationError } from './exam-table.service.shared.js';
import { writableViewFields } from './exam-table.writable-fields.js';
import { invalidateExamTableCache } from './exam-table.cache.js';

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
    const label = normalizeCallingLabel(callingFeatures?.callingLabel);
    const expand = resolveCallingExpandForLabel(
      callingFeatures?.callingExpand,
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
    const centerRows = await repo.listAllRowValuesForView(
      table.id,
      centerFields,
      DEFAULT_EXAM_VIEW,
      { offset: centerOffset, limit: centerLimit },
    );
    const centersProcessed = Math.min(centersTotal, centerOffset + centerRows.length);
    const isLastBatch = centersProcessed >= centersTotal;

    // Mid batches: only load calling rows for this chunk's centers (avoids re-reading 10k+ docs every request).
    // Last batch: full load so orphan soft-hide can see every existing row.
    const existingCalling = isLastBatch
      ? await callingRepo.listAllLite(examId, callingFields)
      : await callingRepo.listLiteByCenterRowIds(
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

    const copyFromCenter = (centerValues, targetValues) => {
      const out = { ...targetValues };
      callingFields.forEach((f) => {
        if (!f?.key) return;
        if (isSharedImportedField(f) && String(f.sharedFromView) === DEFAULT_EXAM_VIEW) {
          if (Object.prototype.hasOwnProperty.call(centerValues, f.key)) {
            out[f.key] = centerValues[f.key];
          }
        }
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

    // Soft-hide orphans only on the final batch (needs full desired set for processed centers).
    // For correctness across chunks: on last batch, rebuild desired keys for ALL centers.
    if (isLastBatch && centersTotal > 0) {
      const allCenters = await repo.listAllRowValuesForView(
        table.id,
        centerFields,
        DEFAULT_EXAM_VIEW,
      );
      const allDesired = new Set();
      const allManaged = new Set();
      allCenters.forEach((centerRow) => {
        const targets = planCallingTargetsForCenterRow({
          centerRow,
          centerFields,
          dateShiftsConfig: dateShifts,
          callingExpand: expand,
          callingLabel: label,
        });
        targets.forEach((t) => allDesired.add(t.key));
        (Array.isArray(dateShifts.dates) ? dateShifts.dates : []).forEach((d) => {
          const dateId = String(d?.id || '').trim();
          if (!dateId) return;
          allManaged.add(`${String(centerRow.id)}::${dateId}`);
        });
      });

      for (const row of existingCalling) {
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
      callingTotal: existingCalling.length + created,
    };
  });

