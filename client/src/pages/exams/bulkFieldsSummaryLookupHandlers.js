import { normalizeSummaryConfig } from './examSummaryFields';
import { newRow } from './bulkFieldsFormModel';

export function createBulkFieldsSummaryLookupHandlers({
  rows,
  summaryEditRid,
  lookupEditRid,
  setSummaryEditRid,
  setSummaryOpen,
  setLookupEditRid,
  setLookupOpen,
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
    handleLookupSave,
    handleSummarySave,
  };
}