import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { InfoTip } from '../../components/PageHeading';
import { Search, X } from 'lucide-react';
import {
  CENTER_CODE_KEY,
  DEFAULT_DEVICE_MASTER_VIEW,
  DEFAULT_EXAM_VIEW,
  EXAM_VIEWS,
  examViewLabel,
} from '@exam-view/shared';
import { uniquePrefixedImportKey } from './examFieldTypes';
import { buildCombinedField, COMBINE_SEPARATORS, DEFAULT_COMBINE_SEPARATOR, separatorForLabel } from './examCombinedFields';
import {
  normalizeUniqueRowAggregates,
  normalizeUniqueRowKeys,
  UNIQUE_ROW_AGGREGATE_OPS,
  UNIQUE_ROW_WHERE_OPS,
  uniqueRowKeysLabel,
} from './examUniqueRows';
import {
  dateShiftSumSourceOptions,
  DATE_SHIFT_ALL_DAY_KEY,
} from './dateShiftsConfig';
import { getExamTable } from './examTableApi';
import { SearchableSelect } from './SearchableSelect';
import './ImportFieldsFromTabModal.css';
import { ImportFieldsUniqueFlow } from './ImportFieldsUniqueFlow';
import { ImportFieldsStandardBody } from './ImportFieldsStandardBody';
import {
  formulaForWhereKey,
  newAggregateRule,
  pageLabel,
  presetLabel,
  uniqueSelectOptions,
} from './importFieldsFromTabModalLabels';

/**
 * Pick fields from another exam tab (live exam) or from another field preset (Settings).
 * Optional: combine 2+ source fields into one read-only joined column.
 */
export const ImportFieldsFromTabModal = ({
  open,
  examId = null,
  currentView,
  currentFields = [],
  /** Other presets to import from (Settings → Field presets). */
  presetSources = null,
  sourcesEmptyHint = '',
  /** Prefill source preset when opened from the rail dropdown. */
  initialPresetId = '',
  /** Existing unique-import config so the user can re-edit it. */
  existingUniqueRowKeys = null,
  existingUniqueRowAggregates = null,
  /** Open scrolled to the Unique import panel (Edit unique import). */
  focusUnique = false,
  onClose,
  onImport,
}) => {
  const presetMode = Array.isArray(presetSources) && !examId;
  // The parent rebuilds `presetSources` / `tabOptions` on every render. Read them through refs so a
  // re-render never resets the user's ticks; only opening the dialog or changing the source does.
  const presetSourcesRef = useRef(presetSources);
  presetSourcesRef.current = presetSources;
  const currentKeys = useMemo(() => new Set(currentFields.map((f) => f.key)), [currentFields]);

  const tabOptions = useMemo(
    () => EXAM_VIEWS.filter((v) => v.key !== currentView),
    [currentView],
  );
  const firstTabKey = tabOptions[0]?.key || DEFAULT_EXAM_VIEW;

  const [sourceView, setSourceView] = useState(tabOptions[0]?.key || DEFAULT_EXAM_VIEW);
  const [sourcePresetId, setSourcePresetId] = useState(presetSources?.[0]?.id || '');
  const [sourceFields, setSourceFields] = useState([]);
  /** Date×shift template from the source tab/preset (e.g. Max all day on Center list format). */
  const [sourceDateShifts, setSourceDateShifts] = useState(null);
  /** Ordered selection (tick order = join / unique-key order by default). */
  const [selectedOrder, setSelectedOrder] = useState([]);
  const [combineMode, setCombineMode] = useState(false);
  /** Selected fields also define a composite unique row key (e.g. State + City + Vendor). */
  const [uniqueMode, setUniqueMode] = useState(false);
  /** Count / sum results written onto this page’s fields for each unique group. */
  const [aggregateRules, setAggregateRules] = useState([]);
  const [combineLabel, setCombineLabel] = useState('');
  const [combineSeparator, setCombineSeparator] = useState(DEFAULT_COMBINE_SEPARATOR);
  const [separatorChoice, setSeparatorChoice] = useState('comma'); // a COMBINE_SEPARATORS id, or 'custom'
  const [query, setQuery] = useState('');
  /** Search box for the source-column list in Unique import. */
  const [srcQuery, setSrcQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const uniquePanelRef = useRef(null);

  const seedUniqueKeys = useMemo(
    () => normalizeUniqueRowKeys(existingUniqueRowKeys),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(normalizeUniqueRowKeys(existingUniqueRowKeys))],
  );
  const seedAggregates = useMemo(
    () => normalizeUniqueRowAggregates(existingUniqueRowAggregates),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(normalizeUniqueRowAggregates(existingUniqueRowAggregates))],
  );
  const seedUniqueKeysSig = seedUniqueKeys.join('|');
  const seedAggregatesSig = JSON.stringify(seedAggregates);
  /** Only re-seed when the modal opens — not when parent features refresh mid-edit. */
  const seededOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      seededOpenRef.current = false;
      return undefined;
    }
    if (seededOpenRef.current) return undefined;
    seededOpenRef.current = true;
    setSourceView(firstTabKey);
    {
      const list = presetSourcesRef.current || [];
      const wanted = String(initialPresetId || '').trim();
      const hit = wanted && list.find((p) => String(p.id) === wanted);
      setSourcePresetId(hit ? String(hit.id) : list[0]?.id || '');
    }
    setCombineMode(false);
    setCombineLabel('');
    setCombineSeparator(DEFAULT_COMBINE_SEPARATOR);
    setSeparatorChoice('comma');
    setQuery('');
    setSrcQuery('');
    setError('');
    // Re-open existing unique import for editing, or when opened via “Unique import”.
    if (seedUniqueKeys.length || focusUnique) {
      setUniqueMode(true);
      setSelectedOrder(seedUniqueKeys);
      setAggregateRules(
        seedAggregates.map((r) => ({
          ...newAggregateRule(r.op),
          op: r.op,
          targetKey: r.targetKey,
          sourceKey: r.sourceKey || '',
          whereKey: r.whereKey || '',
          whereOp: r.whereOp || 'eq',
          whereValue: r.whereValue || '',
          whereFormula: r.whereFormula || '',
        })),
      );
    } else {
      setUniqueMode(false);
      setSelectedOrder([]);
      setAggregateRules([]);
    }
    return undefined;
    // seed*Sig captures content; seed arrays themselves are intentionally omitted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, firstTabKey, seedUniqueKeysSig, seedAggregatesSig, focusUnique]);

  useEffect(() => {
    if (!open || !uniqueMode) return undefined;
    if (!focusUnique && !seedUniqueKeys.length) return undefined;
    const t = window.setTimeout(() => {
      uniquePanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
    return () => window.clearTimeout(t);
  }, [open, uniqueMode, focusUnique, seedUniqueKeysSig]);

  // Fill whereFormula once page/source fields are available (fixes "final_mock (saved)").
  useEffect(() => {
    if (!open || !uniqueMode) return;
    setAggregateRules((prev) => {
      let changed = false;
      const next = prev.map((r) => {
        if (!r.whereKey || String(r.whereFormula || '').trim()) return r;
        const whereFormula = formulaForWhereKey(r.whereKey, currentFields, sourceFields);
        if (!whereFormula) return r;
        changed = true;
        return { ...r, whereFormula };
      });
      return changed ? next : prev;
    });
  }, [open, uniqueMode, currentFields, sourceFields]);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;

    const applySourceList = (list, dateShifts = null) => {
      setSourceFields(list);
      setSourceDateShifts(dateShifts);
      // Keep / restore unique-key selection against the loaded source.
      setSelectedOrder((prev) => {
        const preferred = (prev.length ? prev : seedUniqueKeys).filter((k) =>
          list.some((f) => f.key === k),
        );
        if (seedUniqueKeys.length) return preferred;
        // Switching source preset/tab while editing clears ticks that aren't on the new source.
        return preferred;
      });
    };

    if (presetMode) {
      const preset = (presetSourcesRef.current || []).find((p) => String(p.id) === String(sourcePresetId));
      const list = Array.isArray(preset?.fields) ? preset.fields : [];
      applySourceList(list, preset?.features?.dateShifts || null);
      setLoading(false);
      setError('');
      return () => {
        alive = false;
      };
    }

    if (!examId || !sourceView) return undefined;
    setLoading(true);
    setError('');
    getExamTable(examId, sourceView)
      .then((snap) => {
        if (!alive) return;
        const list = Array.isArray(snap?.fields) ? snap.fields : [];
        applySourceList(list, snap?.features?.dateShifts || null);
      })
      .catch(() => {
        if (!alive) return;
        setSourceFields([]);
        setSourceDateShifts(null);
        setError('Could not load fields from that tab.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, examId, sourceView, sourcePresetId, presetMode]);

  useEffect(() => {
    if (selectedOrder.length < 2 && combineMode) setCombineMode(false);
  }, [selectedOrder, combineMode]);

  useEffect(() => {
    if (uniqueMode || selectedOrder.length < 2) return undefined;
    const panel = document.querySelector('.import-fields-combine');
    panel?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return undefined;
  }, [uniqueMode, selectedOrder.length]);

  useEffect(() => {
    if (!combineMode || combineLabel.trim()) return;
    const labels = selectedOrder
      .map((key) => sourceFields.find((f) => f.key === key)?.label || key)
      .filter(Boolean);
    if (labels.length >= 2) setCombineLabel(labels.join(separatorForLabel(combineSeparator)));
  }, [combineMode, selectedOrder, sourceFields, combineSeparator, combineLabel]);

  const targetFieldOptions = useMemo(() => {
    const list = Array.isArray(currentFields) ? currentFields : [];
    return uniqueSelectOptions(
      list
        .filter((f) => f?.key)
        .map((f) => ({
          value: f.key,
          label: `${f.label || f.key} (${f.key})`,
        })),
    );
  }, [currentFields]);
  const sourceFieldOptions = useMemo(() => {
    const fromDateShifts = dateShiftSumSourceOptions(sourceDateShifts, sourceFields);
    const fromFields = (sourceFields || [])
      .filter((f) => f?.key)
      .map((f) => ({
        value: f.key,
        label: `${f.label || f.key} (${f.key})`,
      }));
    // Date-shift columns (Max all day, shifts, day summaries) first so Sum of… finds them.
    return uniqueSelectOptions([...fromDateShifts, ...fromFields]);
  }, [sourceFields, sourceDateShifts]);
  /** Where should prefer fields you can see on this page (incl. formulas), then source columns. */
  const whereFieldOptions = useMemo(() => {
    const pageFields = (Array.isArray(currentFields) ? currentFields : [])
      .filter((f) => f?.key)
      .map((f) => ({
        value: f.key,
        label: `${f.label || f.key} (${f.key})${f.dataType === 'formula' ? ' · formula' : ''}`,
      }));
    return uniqueSelectOptions([...pageFields, ...sourceFieldOptions]);
  }, [currentFields, sourceFieldOptions]);
  const uniqueKeysPreview = uniqueRowKeysLabel(sourceFields, selectedOrder);
  const uniqueKeyAddOptions = useMemo(
    () =>
      uniqueSelectOptions(
        (sourceFields || [])
          .filter((f) => f?.key && !selectedOrder.includes(f.key))
          .map((f) => ({
            value: f.key,
            label: `${f.label || f.key} (${f.key})`,
          })),
      ),
    [sourceFields, selectedOrder],
  );

  const incompleteAggregateIds = useMemo(() => {
    const bad = new Set();
    for (const r of aggregateRules) {
      if (!String(r.targetKey || '').trim()) bad.add(r.id);
      else if (r.op === 'sum' && !String(r.sourceKey || '').trim()) bad.add(r.id);
    }
    return bad;
  }, [aggregateRules]);

  if (!open) return null;

  const selected = new Set(selectedOrder);
  const toggle = (key) => {
    setSelectedOrder((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };
  const addUniqueKey = (key) => {
    const k = String(key || '').trim();
    if (!k) return;
    setSelectedOrder((prev) => (prev.includes(k) ? prev : [...prev, k]));
  };
  const addSumFor = (key) => {
    setAggregateRules((prev) => [...prev, { ...newAggregateRule('sum'), sourceKey: key }]);
  };
  const srcQ = srcQuery.trim().toLowerCase();
  const sumSourceKeys = new Set(aggregateRules.map((r) => r.sourceKey).filter(Boolean));
  const sourceListFields = (sourceFields || []).filter(
    (f) => f?.key && (!srcQ || `${f.label || ''} ${f.key}`.toLowerCase().includes(srcQ)),
  );
  const removeUniqueKey = (key) => {
    setSelectedOrder((prev) => prev.filter((k) => k !== key));
  };

  const movePart = (key, dir) => {
    setSelectedOrder((prev) => {
      const i = prev.indexOf(key);
      if (i < 0) return prev;
      const j = i + dir;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };

  // Normal import lists every source field (clashing keys are renamed on import).
  // Combine / unique can also use fields already on this page.
  const baseFields = sourceFields;
  const q = query.trim().toLowerCase();
  const filteredFields = q
    ? baseFields.filter((f) => `${f.label || ''} ${f.key}`.toLowerCase().includes(q))
    : baseFields;
  // Unique edit: already-imported fields first so State / City / Vendor are easy to find.
  const listFields = uniqueMode
    ? [...filteredFields].sort((a, b) => {
      const aHere = currentKeys.has(a.key) ? 0 : 1;
      const bHere = currentKeys.has(b.key) ? 0 : 1;
      if (aHere !== bHere) return aHere - bHere;
      const aSel = selected.has(a.key) ? 0 : 1;
      const bSel = selected.has(b.key) ? 0 : 1;
      return aSel - bSel;
    })
    : filteredFields;
  const alreadyHere = sourceFields.filter((f) => currentKeys.has(f.key));
  const sourceHomeView = presetMode
    ? (presetSources || []).find((p) => String(p.id) === String(sourcePresetId))?.view || DEFAULT_EXAM_VIEW
    : sourceView;
  const resolveSourceLabel = () => {
    if (!presetMode) return pageLabel(sourceHomeView);
    const sourcePreset = (presetSources || []).find((p) => String(p.id) === String(sourcePresetId));
    return (
      String(sourcePreset?.name || sourcePreset?.serviceValue || '').trim() ||
      pageLabel(sourceHomeView)
    );
  };

  const patchAggregateRule = (id, patch) => {
    setAggregateRules((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        // Writing to All Day Max without Sum of → default to Max all day from the source.
        if (
          next.op === 'sum' &&
          !String(next.sourceKey || '').trim() &&
          /all_?day.*max|max.*all_?day/i.test(String(next.targetKey || ''))
        ) {
          const allDay =
            sourceFieldOptions.find((o) => o.value === DATE_SHIFT_ALL_DAY_KEY) ||
            sourceFieldOptions.find((o) => /allday|all_day/i.test(String(o.value || '')));
          if (allDay) next.sourceKey = allDay.value;
        }
        return next;
      }),
    );
  };

  const handleImport = () => {
    if (!selectedOrder.length) {
      setError(
        uniqueMode
          ? 'Select the unique key fields (including ones already on this page).'
          : 'Select at least one field to import.',
      );
      return;
    }

    if (combineMode) {
      if (selectedOrder.length < 2) {
        setError('Pick at least two fields to combine.');
        return;
      }
      try {
        const sourceLabel = resolveSourceLabel();
        const combinedField = buildCombinedField({
          label: combineLabel,
          keys: selectedOrder,
          separator: combineSeparator,
          sourceView: sourceHomeView,
          takenKeys: [...currentKeys],
          sourceFields,
        });
        onImport?.({
          combinedField: { ...combinedField, sharedFromLabel: sourceLabel },
          sourceView: sourceHomeView,
          sourceLabel,
        });
        onClose?.();
      } catch (err) {
        setError(err?.message || 'Could not build the combined column.');
      }
      return;
    }

    const uniqueRowKeys = uniqueMode ? normalizeUniqueRowKeys(selectedOrder) : [];
    if (
      uniqueMode &&
      aggregateRules.some(
        (r) =>
          String(r.whereKey || '').trim() &&
          (r.whereOp === 'eq' || r.whereOp === 'neq' || !r.whereOp) &&
          !String(r.whereValue || '').trim(),
      )
    ) {
      setError('Where equals / not equals needs a condition value (e.g. Yes).');
      return;
    }
    // Auto-fill Sum of → Max all day when Write to is All Day Max (same as patch helper).
    const preparedRules = uniqueMode
      ? aggregateRules.map((r) => {
          if (
            r.op === 'sum' &&
            !String(r.sourceKey || '').trim() &&
            /all_?day.*max|max.*all_?day/i.test(String(r.targetKey || ''))
          ) {
            const allDay =
              sourceFieldOptions.find((o) => o.value === DATE_SHIFT_ALL_DAY_KEY) ||
              sourceFieldOptions.find((o) => /allday|all_day/i.test(String(o.value || '')));
            if (allDay) return { ...r, sourceKey: allDay.value };
          }
          return r;
        })
      : aggregateRules;
    if (uniqueMode && preparedRules.some((r) => r.sourceKey !== aggregateRules.find((x) => x.id === r.id)?.sourceKey)) {
      setAggregateRules(preparedRules);
    }

    if (
      uniqueMode &&
      preparedRules.some(
        (r) =>
          !String(r.targetKey || '').trim() ||
          (r.op === 'sum' && !String(r.sourceKey || '').trim()),
      )
    ) {
      const missingSumOf = preparedRules.some(
        (r) => r.op === 'sum' && !String(r.sourceKey || '').trim(),
      );
      setError(
        missingSumOf
          ? 'Sum needs a “Sum of” field (e.g. Max all day). Pick it under Sum of, or delete that Sum row with the trash icon.'
          : 'Each calculation needs a “Write to” field on this page.',
      );
      return;
    }
    // Write to must be a real column already on this page (never a ghost “(saved)” key).
    if (
      uniqueMode &&
      preparedRules.some((r) => {
        const targetKey = String(r.targetKey || '').trim();
        return targetKey && !currentKeys.has(targetKey);
      })
    ) {
      setError(
        'Write to must be a column that already exists on this page. Add the result field in Bulk add first (e.g. Tab Sent), then pick it here.',
      );
      return;
    }

    const draftedAggregates = uniqueMode
      ? preparedRules.map((r) => {
          const whereKey = r.whereKey;
          const whereFormula =
            String(r.whereFormula || '').trim() ||
            formulaForWhereKey(whereKey, currentFields, sourceFields);
          return {
            op: r.op,
            targetKey: r.targetKey,
            sourceKey: r.sourceKey,
            whereKey,
            whereOp: r.whereOp,
            whereValue: r.whereValue,
            ...(whereFormula ? { whereFormula } : {}),
          };
        })
      : [];
    const uniqueRowAggregates = uniqueMode
      ? normalizeUniqueRowAggregates(draftedAggregates)
      : [];
    if (uniqueMode && preparedRules.length && uniqueRowAggregates.length !== preparedRules.length) {
      setError('Each calculation needs a “Write to” field; Sum also needs “Sum of”.');
      return;
    }
    const sourceLabel = resolveSourceLabel();
    const pickedByKey = new Map();
    const taken = new Set(currentKeys);
    let renamedCount = 0;
    for (const key of selectedOrder) {
      const f = sourceFields.find((x) => x.key === key);
      if (!f) continue;
      // Unique import only pulls in keys that are not already on this page.
      if (uniqueMode) {
        if (!currentKeys.has(f.key)) pickedByKey.set(f.key, f);
        continue;
      }
      // Never duplicate the shared center identity column.
      if (f.key === CENTER_CODE_KEY && currentKeys.has(f.key)) continue;
      if (!taken.has(f.key)) {
        pickedByKey.set(f.key, f);
        taken.add(f.key);
        continue;
      }
      // Same key already on page → independent copy with a source-prefixed key.
      const newKey = uniquePrefixedImportKey(f.key, sourceLabel, taken);
      const { sharedFromView: _priorHome, ...rest } = f;
      pickedByKey.set(newKey, {
        ...rest,
        key: newKey,
        sharedFromView: undefined,
        sharedFromLabel: sourceLabel,
        importRenamedFrom: f.key,
      });
      taken.add(newKey);
      renamedCount += 1;
    }
    // Sum-of / Where values stay on the shared center row bag. The API slim payload keeps
    // those keys via features.uniqueRowAggregates (collectUniqueImportDependencyKeys) — do
    // not invent destination-page columns for source fields or missing Write-to targets.
    // Write-to was validated above against currentKeys.
    const picked = Array.from(pickedByKey.values());
    if (!picked.length && !uniqueRowKeys.length) {
      setError(
        uniqueMode
          ? 'Select at least one field that is not already on this page.'
          : 'Select at least one field to import.',
      );
      return;
    }
    if (uniqueMode && uniqueRowKeys.length < 1) {
      setError('Pick at least one field for the unique key.');
      return;
    }
    onImport?.({
      fields: picked,
      sourceView: sourceHomeView,
      sourceLabel,
      renamedCount,
      ...(uniqueMode
        ? {
            uniqueRowKeys,
            // Always send aggregates in unique mode (including []) so parent can persist Where.
            uniqueRowAggregates,
          }
        : {}),
    });
    onClose?.();
  };

  const dismissOverlay = (e) => {
    // Close on backdrop mousedown + preventDefault so the ghost click cannot
    // hit a modal underneath (e.g. Bulk add fields) after this one unmounts.
    if (e.target !== e.currentTarget) return;
    e.preventDefault();
    e.stopPropagation();
    onClose?.();
  };

  return createPortal(
    <div
      className="import-fields-overlay"
      onMouseDown={dismissOverlay}
      role="presentation"
    >
      <div
        className={`import-fields-modal${uniqueMode ? ' is-unique' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={presetMode ? 'Import fields from another preset' : 'Import fields from another tab'}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header className="import-fields-header">
          <div className="import-fields-header-title">
            <h2 className="import-fields-title">
              {presetMode ? 'Import fields from another preset' : 'Import fields from another tab'}
              <InfoTip title="About importing" label="About importing fields">
                Unique import: group by keys (State · City · Vendor), then map Count / Sum onto this page.
                Sum sources belong in Calculations, not keys. Or turn Unique import off to copy or combine columns.
              </InfoTip>
            </h2>
          </div>
          {!uniqueMode && sourceFields.length > 6 ? (
            <label className="import-fields-search import-fields-header-search">
              <Search size={14} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search fields…"
                aria-label="Search fields"
              />
            </label>
          ) : null}
        </header>

        <div className="import-fields-controls">
          {presetMode ? (
            (presetSources || []).length === 0 ? (
              <p className="import-fields-empty">
                {sourcesEmptyHint
                  || 'Create at least one other preset first (e.g. Center list for this service), then import its columns here.'}
              </p>
            ) : (
              <div className="import-fields-source">
                <span>From</span>
                <SearchableSelect
                  ariaLabel="Source preset"
                  value={String(sourcePresetId)}
                  onChange={(v) => setSourcePresetId(v)}
                  options={(presetSources || []).map((p) => ({
                    value: String(p.id),
                    label: `${presetLabel(p)} (${p.fieldCount ?? p.fields?.length ?? 0} fields)`,
                  }))}
                  searchPlaceholder="Search presets…"
                />
              </div>
            )
          ) : (
            <div className="import-fields-source">
              <span>From</span>
              <SearchableSelect
                ariaLabel="Source tab"
                value={sourceView}
                onChange={(v) => setSourceView(v)}
                options={tabOptions.map((v) => ({ value: v.key, label: v.label }))}
              />
            </div>
          )}

          <label className="import-fields-combine-toggle import-fields-mode-toggle">
            <input
              type="checkbox"
              checked={uniqueMode}
              onChange={(e) => {
                const on = e.target.checked;
                setUniqueMode(on);
                if (on) {
                  setCombineMode(false);
                  setQuery('');
                }
              }}
            />
            <span>Unique import</span>
          </label>
        </div>

        {error && (
          <p className="import-fields-error" role="alert">
            {error}
          </p>
        )}

        {uniqueMode ? (
          <ImportFieldsUniqueFlow
            uniquePanelRef={uniquePanelRef}
            sourceListFields={sourceListFields}
            sourceFields={sourceFields}
            loading={loading}
            srcQuery={srcQuery}
            setSrcQuery={setSrcQuery}
            selectedOrder={selectedOrder}
            sumSourceKeys={sumSourceKeys}
            addUniqueKey={addUniqueKey}
            addSumFor={addSumFor}
            currentKeys={currentKeys}
            uniqueKeyAddOptions={uniqueKeyAddOptions}
            aggregateRules={aggregateRules}
            setAggregateRules={setAggregateRules}
            incompleteAggregateIds={incompleteAggregateIds}
            patchAggregateRule={patchAggregateRule}
            sourceFieldOptions={sourceFieldOptions}
            targetFieldOptions={targetFieldOptions}
            whereFieldOptions={whereFieldOptions}
            currentFields={currentFields}
            movePart={movePart}
            removeUniqueKey={removeUniqueKey}
            uniqueKeysPreview={uniqueKeysPreview}
          />
        ) : (
          <ImportFieldsStandardBody
            loading={loading}
            presetMode={presetMode}
            sourcesEmptyHint={sourcesEmptyHint}
            presetSources={presetSources}
            sourceView={sourceView}
            sourceFields={sourceFields}
            listFields={listFields}
            q={q}
            currentKeys={currentKeys}
            combineMode={combineMode}
            setCombineMode={setCombineMode}
            setUniqueMode={setUniqueMode}
            selected={selected}
            toggle={toggle}
            selectedOrder={selectedOrder}
            alreadyHere={alreadyHere}
            combineLabel={combineLabel}
            setCombineLabel={setCombineLabel}
            separatorChoice={separatorChoice}
            setSeparatorChoice={setSeparatorChoice}
            setCombineSeparator={setCombineSeparator}
            combineSeparator={combineSeparator}
            movePart={movePart}
            sourceHomeView={sourceHomeView}
          />
        )}
        <footer className="import-fields-footer">
          <span className="import-fields-count" aria-live="polite">
            {uniqueMode
              ? `${selectedOrder.length} unique key${selectedOrder.length === 1 ? '' : 's'}${
                  aggregateRules.length
                    ? ` · ${aggregateRules.length} calculation${aggregateRules.length === 1 ? '' : 's'}`
                    : ''
                }`
              : selectedOrder.length
                ? `${selectedOrder.length} selected`
                : 'None selected'}
          </span>
          <button type="button" className="import-fields-btn secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="import-fields-btn primary"
            onClick={handleImport}
            disabled={loading || selectedOrder.length === 0 || (combineMode && selectedOrder.length < 2)}
          >
            {combineMode
              ? 'Add combined column'
              : uniqueMode
                ? 'Save unique import'
                : `Import ${selectedOrder.length || ''} field${selectedOrder.length === 1 ? '' : 's'}`}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
