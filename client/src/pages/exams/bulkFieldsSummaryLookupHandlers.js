import { DEFAULT_EXAM_VIEW, examViewLabel, isOwnRowSetView } from '@exam-view/shared';
import { normalizeSummaryConfig } from './examSummaryFields';
import { newRow } from './bulkFieldsFormModel';

const isPlainCombinePart = (dataType) => dataType !== 'combined' && dataType !== 'summary';

/** Columns that can be joined into a combined column (plain stored values only). */
export const combinedPartChoices = (rows, excludeRid = null, sharedFields = []) => {
  const fromPage = (rows || [])
    .filter((r) => String(r.key || '').trim() && r.rid !== excludeRid)
    .filter((r) => isPlainCombinePart(r.dataType))
    .map((r) => ({
      key: String(r.key).trim(),
      label: r.label || r.key,
      dataType: r.dataType,
      onPage: true,
    }));

  const seen = new Set(fromPage.map((p) => p.key));
  const fromShared = [];
  (sharedFields || []).forEach((f) => {
    const key = String(f?.key || '').trim();
    if (!key || seen.has(key) || !isPlainCombinePart(f?.dataType)) return;
    seen.add(key);
    fromShared.push({
      key,
      label: f.label || key,
      dataType: f.dataType,
      onPage: false,
      sourceLabel: f.sourceLabel || examViewLabel(f.sourceView || DEFAULT_EXAM_VIEW),
    });
  });

  return [...fromPage, ...fromShared];
};

/**
 * Shared-bag fields (same service, non–own-row presets) that combined columns may
 * join without putting those columns on the current page list.
 */
export const sharedBagFieldsForCombine = ({
  presetSources = [],
  currentServiceValue = '',
  currentView = null,
} = {}) => {
  if (isOwnRowSetView(currentView)) return [];
  const svc = String(currentServiceValue || '').trim();
  const out = [];
  (presetSources || []).forEach((preset) => {
    const view = String(preset?.view || DEFAULT_EXAM_VIEW);
    if (isOwnRowSetView(view)) return;
    if (svc && String(preset?.serviceValue || '').trim() !== svc) return;
    const sourceLabel = String(preset?.name || '').trim() || examViewLabel(view);
    (preset?.fields || []).forEach((f) => {
      out.push({
        ...f,
        sourceView: view,
        sourceLabel,
      });
    });
  });
  return out;
};

export function createBulkFieldsSummaryLookupHandlers({
  rows,
  summaryEditRid,
  lookupEditRid,
  combinedEditRid,
  setSummaryEditRid,
  setSummaryOpen,
  setLookupEditRid,
  setLookupOpen,
  setCombinedEditRid,
  setCombinedOpen,
  update,
  setNotice,
  insertBulkRows,
  setTab,
  maxRows,
}) {
  const openSummaryModal = (rid = null) => {
    setSummaryEditRid(rid);
    setSummaryOpen(true);
  };

  /** Edit the parts / separator / name of an existing combined column (preset editor). */
  const openCombinedModal = (rid) => {
    if (!rid) return;
    setCombinedEditRid(rid);
    setCombinedOpen(true);
  };

  const handleCombinedSave = (built) => {
    if (!built || !combinedEditRid) return;
    update(combinedEditRid, {
      label: built.label,
      dataType: 'combined',
      combineKeys: built.combineKeys,
      combineSeparator: built.combineSeparator,
      autoFill: 'none',
      required: false,
    });
    setNotice('Combined column updated. Save to keep it.');
  };

  const openLookupModal = (rid = null) => {
    setLookupEditRid(rid);
    setLookupOpen(true);
  };

  const handleLookupSave = (cfg) => {
    if (!cfg || !lookupEditRid) return;
    update(lookupEditRid, {
      dataType: 'lookup',
      lookupFromView: cfg.view,
      lookupFromColumn: cfg.column,
      lookupFromMatch: cfg.match,
      autoFill: 'none',
      required: false,
    });
    setNotice('Lookup updated. Save to keep it.');
  };

  const handleSummarySave = (built) => {
    const summary = normalizeSummaryConfig(built?.summary);
    if (!summary) return;
    if (summaryEditRid) {
      const existing = rows.find((r) => r.rid === summaryEditRid);
      update(summaryEditRid, {
        label: built.label,
        summary,
        dataType: 'summary',
        autoFill: 'none',
        required: false,
        ...(existing?.existingId ? {} : { key: built.key, keyTouched: true }),
      });
      setNotice('Summary column updated. Save to keep it.');
      return;
    }
    insertBulkRows(
      [
        {
          ...newRow('summary'),
          label: built.label,
          key: built.key,
          keyTouched: true,
          summary,
          autoFill: 'none',
          required: false,
        },
      ],
      'Summary column added. Save to keep it.',
    );
    setTab('fields');
  };

  return {
    openSummaryModal,
    openLookupModal,
    openCombinedModal,
    handleLookupSave,
    handleSummarySave,
    handleCombinedSave,
  };
}