import { useConfirm } from '../../feedback';
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Settings2, Plus, X, Pencil } from 'lucide-react';
import {
  EXAM_FIELD_TYPES,
  OPTIONS_FIELD_TYPES,
  CHOICE_FIELD_TYPES,
  DATE_LINK_TYPES,
  emptyFieldForm,
  emptyPhoneValidation,
  emptyAadhaarValidation,
  emptySequenceConfig,
  normalizeSequenceConfig,
  editorDataTypeForField,
  isSmartPickField,
  slugifyKey,
  normalizeFieldKey,
  isValidFieldKey,
  getConfigListOptions,
} from './examFieldTypes';
import { importedSourceLabel } from '@exam-view/shared';
import { isCombinedField } from './examCombinedFields';
import { isSummaryField, summaryChipText } from './examSummaryFields';
import { FIELD_GROUP_ALL, FIELD_GROUP_DETAILS, buildFieldGroups } from './fieldGroups';

import { isLinkedField, listLookupSources, humanizeGroup } from './tableLookupApi';
import { BulkFieldsModal } from './BulkFieldsModal';
import { CallingStatusCountsModal } from './CallingStatusCountsModal';
import { ColumnGroupsModal } from './ColumnGroupsModal';
import { ExamFieldEditorForm } from './ExamFieldEditorForm';
import { ExamFieldListPanel } from './ExamFieldListPanel';
import { EfbPageRail } from './EfbPageRail';
import { ensureFocusDateFields } from './dateShiftsConfig';
import { focusDateTargetsFromAggregates } from './examUniqueRows';
import { createExamFieldSaveHandler } from './examFieldBuilderSave';
import { normalizeCallingStatusCounts } from './callingStatusCounts';

const showCallingStatusCountsForView = (view, onChangeCb) =>
  String(view || '').trim() === 'op-guard-list' || typeof onChangeCb === 'function';


export const ExamFieldBuilder = ({
  open,
  fields,
  onClose,
  onChange,
  title = 'Fields',
  subtitle,
  topSlot = null,
  footer = null,
  reservedKeys = [],
  /** Field keys that cannot be deleted (e.g. Location DB fixed columns). */
  lockedKeys = [],
  deleteConfirm,
  bulkModalProps = {},
  startWithNewField = false,
  allowUnique = false,
  /** Parent exam field defs ({ key, label }) for “From exam” mirroring on center lists. */
  examSourceFields = [],
  /** Center-list builders only — exam management must not offer “From exam”. */
  enableFromExam = false,
  /** Enables Bulk add → Import from tab (shared columns across exam pages). */
  examId = null,
  currentView = null,
  /** Enables Bulk add → Import from preset (Settings → Field presets). */
  presetSources = null,
  /** Shown when presetSources is empty. */
  sourcesEmptyHint = '',
  /** Current preset service — resolves import badges to the matching source preset name. */
  currentServiceValue = '',
  /** Shown in Bulk add so the user knows which preset / exam page they are editing. */
  bulkWorkingContext = '',
  /** Date × shift template from features.dateShifts (Bulk add → Date shifts). */
  dateShifts = null,
  onDateShiftsChange = null,
  /** Composite unique row keys from Bulk add → Unique import (`features.uniqueRowKeys`). */
  uniqueRowKeys = null,
  uniqueRowAggregates = null,
  callingStatusCounts = null,
  onCallingStatusCountsChange = null,
  onUniqueRowKeysChange = null,
  /** Apply unique keys + count/sum as soon as Import finishes (Field presets). */
  onUniqueImportChange = null,
  /**
   * Date shifts are for exam Center-list setup only.
   * Field presets pass false. Exam Center list omits this (defaults from currentView).
   */
  enableDateShifts = null,
  /** Center-list–hidden shift ids — Exam Day checklist / Add missing skip those families. */
  hiddenExamDayShiftIds = null,
  /**
   * 'drawer' (default) = right-side overlay. 'page' = inline full-width editor for a dedicated
   * page: no overlay / scroll lock, Escape never closes the host, footers become sticky bars.
   */
  variant = 'drawer',
  /** Page mode: rail selection (controlled). FIELD_GROUP_DETAILS shows `topSlot`. */
  activeGroup: activeGroupProp,
  onActiveGroupChange,
  /** Page mode: rail label + icon badge for the `topSlot` pane. */
  detailsLabel = 'Details',
  detailsAlert = false,
  /** Page mode: extra rail block after Preset details (e.g. Op/Guard Calling rules). */
  railExtra = null,
  /** Replace this list with a saved preset (Center-CSR field drawer). */
  onLoadPreset = null,
  loadPresetBusy = false,
}) => {
  const isPage = variant === 'page';
  const formId = useId();
  const confirm = useConfirm();
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState(emptyFieldForm);
  const [error, setError] = useState('');
  const [typesOpen, setTypesOpen] = useState(false);
  const [dragFieldId, setDragFieldId] = useState(null);
  const [dragOverFieldId, setDragOverFieldId] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkAutoImport, setBulkAutoImport] = useState(false);
  const [bulkImportPresetId, setBulkImportPresetId] = useState('');
  const [callingCountsOpen, setCallingCountsOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [lookupSources, setLookupSources] = useState([]);
  const [fieldSearch, setFieldSearch] = useState('');
  // Multi-select mode for deleting several fields with one confirmation.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const rootRef = useRef(null);
  const [splitEl, setSplitEl] = useState(null);

  // Page mode: grow the list so Save sits flush above the app Support strip.
  useLayoutEffect(() => {
    const host = rootRef.current;
    if (!isPage || !splitEl || !host) return undefined;
    const saveBar = host.querySelector('.exams-drawer-footer');
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (window.matchMedia('(max-width: 768px)').matches) {
          host.style.removeProperty('--efb-split-max');
          return;
        }
        const splitTop = splitEl.getBoundingClientRect().top;
        const saveH = saveBar ? saveBar.getBoundingClientRect().height : 64;
        const appFooter = document.querySelector('.app-footer');
        const floor = appFooter
          ? appFooter.getBoundingClientRect().top
          : window.innerHeight;
        // Fill to the Support strip (or viewport bottom), leaving room for Cancel / Save.
        const avail = Math.floor(floor - splitTop - saveH);
        host.style.setProperty('--efb-split-max', `${Math.max(360, avail)}px`);
      });
    };
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, true);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (ro) {
      ro.observe(host);
      if (saveBar) ro.observe(saveBar);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', fit);
      window.removeEventListener('scroll', fit, true);
      ro?.disconnect();
      host.style.removeProperty('--efb-split-max');
    };
  }, [isPage, splitEl]);
  const [activeGroupLocal, setActiveGroupLocal] = useState(FIELD_GROUP_ALL);
  const activeGroup = activeGroupProp ?? activeGroupLocal;
  const setActiveGroup = (id) => {
    setActiveGroupLocal(id);
    onActiveGroupChange?.(id);
  };

  const isEditing = Boolean(form.id);
  // These derived flags are read by handleSave — keep them here.
  const needsOptions = OPTIONS_FIELD_TYPES.has(form.dataType);
  const isChoiceField = CHOICE_FIELD_TYPES.has(form.dataType);
  const needsFormula = form.dataType === 'formula';

  // Add Date Total Center / Date Max All Day when Unique import gains count / Max-all-day.
  // Do not depend on `fields` — re-running after a delete was undeleting those columns.
  // Write-to result columns are real page fields only (created by the user / Bulk add).
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;
  useEffect(() => {
    if (!open) return;
    const { countTargetKey, sumTargetKey } = focusDateTargetsFromAggregates(uniqueRowAggregates);
    if (!countTargetKey && !sumTargetKey) return;
    const { fields: next, changed } = ensureFocusDateFields(fieldsRef.current, {
      countTargetKey,
      sumTargetKey,
    });
    if (changed) onChange(next);
  }, [open, uniqueRowAggregates, onChange]);

  useEffect(() => {
    if (!open) {
      setEditorOpen(false);
      setForm(emptyFieldForm());
      setError('');
      setTypesOpen(false);
      setBulkOpen(false);
      setFieldSearch('');
    }
  }, [open]);

  // Opened from an "Add field" button: jump straight into the new-field form.
  useEffect(() => {
    if (open && startWithNewField) {
      setForm({ ...emptyFieldForm(), dataType: 'text' });
      setError('');
      setTypesOpen(false);
      setEditorOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, startWithNewField]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (editorOpen) {
          setEditorOpen(false);
          setForm(emptyFieldForm());
          setError('');
        } else if (bulkOpen) {
          setBulkOpen(false);
        } else if (!isPage) {
          onClose?.();
        }
      }
    };
    const lockScroll = !isPage || editorOpen;
    if (lockScroll) document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      if (lockScroll) document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, editorOpen, bulkOpen, onClose, isPage]);

  // Page mode: focus the field editor modal when it opens.
  useEffect(() => {
    if (!isPage || !open || !editorOpen) return;
    const el = document.querySelector('.efb-field-modal');
    el?.querySelector('input:not([type="hidden"]), select, textarea')?.focus({ preventScroll: true });
  }, [isPage, open, editorOpen, form.id]);

  // Tables a field can read options from (table lookup, phone match, or linked value editor).
  const wantsLookupSources =
    open &&
    editorOpen &&
    (form.dataType === 'smartPick' ||
      form.optionsSource === 'table' ||
      form.dataType === 'linked' ||
      form.dataType === 'phone');
  useEffect(() => {
    if (!wantsLookupSources || lookupSources.length > 0) return undefined;
    let cancelled = false;
    listLookupSources()
      .then((rows) => {
        if (!cancelled) setLookupSources(rows);
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [wantsLookupSources, lookupSources.length]);

  // Must stay above the `!open` return — hooks cannot run only when the drawer is open.
  const lockedKeySet = useMemo(
    () => new Set((lockedKeys || []).map((k) => String(k))),
    [lockedKeys],
  );

  if (!open) return null;

  const Shell = isPage ? 'section' : 'aside';
  const footerClass = `exams-drawer-footer exams-drawer-footer-compact${isPage ? ' exams-drawer-footer--sticky' : ''}`;

  const typeLabel = (valueOrField) => {
    if (valueOrField && typeof valueOrField === 'object') {
      if (isSmartPickField(valueOrField)) return 'Smart pick';
      return EXAM_FIELD_TYPES.find((t) => t.value === valueOrField.dataType)?.label || valueOrField.dataType;
    }
    if (valueOrField === 'smartPick') return 'Smart pick';
    return EXAM_FIELD_TYPES.find((t) => t.value === valueOrField)?.label || valueOrField;
  };

  const fieldMeta = (field) => {
    const parts = [];
    if (field.key) parts.push(field.key);
    parts.push(typeLabel(field));
    if (field.allowMultiple) parts.push('Multi');
    if (field.optionsSource === 'config') parts.push('Config');
    if (isSmartPickField(field) || field.optionsSource === 'table') {
      parts.push(field.lookupGroup ? `Group · ${humanizeGroup(field.lookupGroup)}` : 'Table');
    }
    if (field.optionsSource === 'userTags') {
      const n = Array.isArray(field.userTagIds) ? field.userTagIds.length : 0;
      parts.push(n ? `User tags (${n})` : 'User tags');
    }
    if (isLinkedField(field)) parts.push(`from ${field.linkedFrom.fieldKey}.${field.linkedFrom.column}`);
    if (field.dataType === 'fromExam' && field.examFieldKey) parts.push(`exam.${field.examFieldKey}`);
    if (field.dataType === 'sequence' && field.sequence) {
      const seq = normalizeSequenceConfig(field.sequence);
      const sample = `${seq.prefix}${String(seq.next).padStart(seq.padLength, '0')}`;
      parts.push(`next ${sample}`);
    }
    if (field.dataType === 'lookup' && field.lookupFrom) {
      parts.push(`lookup · ${field.lookupFrom.view}.${field.lookupFrom.column}`);
    }
    // Source name lives on the import badge (tooltip) — skip repeating “Shared from …” here.
    if (isCombinedField(field)) {
      const src = importedSourceLabel(field, {
        presets: presetSources,
        preferredService: currentServiceValue,
      });
      parts.push(
        `Combined (${field.combine.keys.join(field.combine.separator ?? ', ')})` +
        (src ? ` · ${src}` : ''),
      );
    }
    if (isSummaryField(field)) {
      parts.push(`Summary (${summaryChipText(field.summary)})`);
    }
    if (field.scheduleRole === 'start') parts.push('Schedule start');
    if (field.scheduleRole === 'end') parts.push('Schedule end');
    if (field.autoFill && field.autoFill !== 'none') parts.push('Auto');
    if (field.sameAsFieldKey) parts.push('Same-as');
    if (field.required) parts.push('Required');
    if (field.unique) parts.push('Unique');
    if (field.focusDateColumn === 'totalCenter') parts.push('Date count');
    if (field.focusDateColumn === 'maxAllDay') parts.push('Date max');
    return parts.join(' · ');
  };

  // Page mode rail: origin (own / imported per preset) and dependency groups, plus "used by" links.
  const { sections: groupSections, usedBy } = buildFieldGroups(fields, {
    presets: presetSources || [],
    currentServiceValue,
    uniqueRowKeys,
  });
  const hasDetails = isPage && Boolean(topSlot);
  const showDetails = hasDetails && activeGroup === FIELD_GROUP_DETAILS;
  const groupItems = groupSections.flatMap((sec) => sec.items);
  const activeItem = isPage
    ? groupItems.find((it) => it.id === activeGroup) || groupItems[0]
    : null;
  /** When viewing an Imported-from source, Add / Bulk add should import from that preset. */
  const activeImportPresetId =
    activeItem?.kind === 'source' && activeItem.presetId ? String(activeItem.presetId) : '';
  const groupFields = activeItem && activeItem.id !== FIELD_GROUP_ALL
    ? fields.filter((f) => activeItem.ids.has(f.id))
    : fields;

  const searchQuery = fieldSearch.trim().toLowerCase();
  const visibleFields = searchQuery
    ? groupFields.filter((field) => {
      const haystack = [
        field.label,
        field.key,
        typeLabel(field.dataType),
        field.dataType,
        fieldMeta(field),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(searchQuery);
    })
    : groupFields;
  const isFiltered = Boolean(searchQuery) || groupFields.length !== fields.length;


  const openCreate = (dataType = 'text') => {
    setForm({
      ...emptyFieldForm(),
      dataType,
      allowMultiple: dataType === 'multiselect',
      sequence: emptySequenceConfig(),
      ...(dataType === 'sequence' ? { unique: true, required: false, autoFill: 'none' } : {}),
      ...(dataType === 'smartPick' ? { optionsSource: 'table', allowMultiple: false } : {}),
    });
    setError('');
    setTypesOpen(false);
    setEditorOpen(true);
  };

  const openEdit = (field) => {
    const phoneVal = field.phoneValidation || emptyPhoneValidation();
    const editType = editorDataTypeForField(field);
    setForm({
      id: field.id,
      label: field.label,
      key: field.key || '',
      keyTouched: true,
      dataType: editType,
      required: Boolean(field.required),
      filterAsList: Boolean(field.filterAsList),
      unique: Boolean(field.unique) || field.dataType === 'sequence',
      optionsText: (field.options || []).join('\n'),
      formula: field.formula || '',
      autoFill: field.autoFill || 'none',
      layout: field.layout || 'full',
      optionsSource: editType === 'smartPick' ? 'table' : field.optionsSource || 'manual',
      configListId: field.configListId || '',
      userTagIds: Array.isArray(field.userTagIds) ? field.userTagIds.map(String) : [],
      lookupTable: field.tableSource?.table || '',
      lookupColumn: field.tableSource?.column || '',
      lookupDetail: field.tableSource?.detailColumn || '',
      linkedFieldKey: field.linkedFrom?.fieldKey || '',
      linkedColumn: field.linkedFrom?.column || '',
      examFieldKey: field.examFieldKey || '',
      scheduleRole: field.scheduleRole === 'start' || field.scheduleRole === 'end' ? field.scheduleRole : '',
      allowMultiple:
        editType === 'smartPick'
          ? false
          : field.optionsSource === 'userTags'
            ? true
            : Boolean(field.allowMultiple) || field.dataType === 'multiselect',
      sameAsFieldKey: field.sameAsFieldKey || '',
      sameAsDefaultOn: field.sameAsDefaultOn !== false,
      defaultValue: Array.isArray(field.defaultValue)
        ? String(field.defaultValue[0] || '')
        : String(field.defaultValue || ''),
      phoneValidation: {
        mode: phoneVal.mode || 'none',
        pattern: phoneVal.pattern || '',
        message: phoneVal.message || '',
      },
      aadhaarValidation: {
        ...emptyAadhaarValidation(),
        ...(field.aadhaarValidation && typeof field.aadhaarValidation === 'object'
          ? field.aadhaarValidation
          : {}),
        enabled: Boolean(field.aadhaarValidation?.enabled),
      },
      sequence: normalizeSequenceConfig(field.sequence || emptySequenceConfig()),
    });
    setError('');
    setEditorOpen(true);
  };

  // Rail shortcut: Bulk add with Import open on a chosen preset (or first if none picked).
  const openImportFromPreset = (presetId = '') => {
    // The "Import from preset" dropdown state lives in EfbPageRail and closes itself on outside click / select.
    setTypesOpen(false);
    setBulkImportPresetId(presetId ? String(presetId) : '');
    setBulkAutoImport(true);
    setBulkOpen(true);
  };

  const openBulk = () => {
    // On an Imported-from source, jump straight into importing more from that preset.
    if (activeImportPresetId) {
      openImportFromPreset(activeImportPresetId);
      return;
    }
    setTypesOpen(false);
    setBulkAutoImport(false);
    setBulkImportPresetId('');
    setBulkOpen(true);
  };

  const openAddMenu = () => {
    if (activeImportPresetId) {
      openImportFromPreset(activeImportPresetId);
      return;
    }
    setTypesOpen((v) => !v);
  };

  const closeBulk = () => {
    setBulkOpen(false);
    setBulkAutoImport(false);
    setBulkImportPresetId('');
  };

  const handleBulkAdd = (newFields, updatedFields = [], removedIds = [], order = [], meta = {}) => {
    const hasFieldEdits =
      (Array.isArray(newFields) && newFields.length > 0) ||
      (Array.isArray(updatedFields) && updatedFields.length > 0) ||
      (Array.isArray(removedIds) && removedIds.length > 0);
    const applyOrder = (list) => {
      if (!Array.isArray(order) || !order.length) return list;
      // The bulk grid's row order is the field order (`id:<id>` for existing, `key:<key>` for new).
      const rank = new Map(order.map((token, i) => [token, i]));
      const rankOf = (f, i) => rank.get(`id:${f.id}`) ?? rank.get(`key:${f.key}`) ?? order.length + i;
      return list
        .map((f, i) => ({ f, r: rankOf(f, i) }))
        .sort((a, b) => a.r - b.r)
        .map((x) => x.f);
    };
    if (hasFieldEdits) {
      const updatedById = new Map(updatedFields.map((f) => [f.id, f]));
      const gone = new Set(removedIds);
      const existingKeys = new Set(
        fields.map((f) => String(f?.key || '').trim()).filter(Boolean),
      );
      // Skip "new" rows whose key already exists on the parent (Unique-import ensure race).
      const safeNew = (Array.isArray(newFields) ? newFields : []).filter((f) => {
        const k = String(f?.key || '').trim();
        return k && !existingKeys.has(k);
      });
      const merged = [...fields.map((f) => updatedById.get(f.id) || f), ...safeNew].filter(
        (f) => !gone.has(f.id),
      );
      // Prefer existing id when the same key appears twice.
      const byKey = new Map();
      for (const f of merged) {
        const k = String(f?.key || '').trim();
        if (!k) continue;
        const prev = byKey.get(k);
        if (!prev || (f.id && !prev.id)) byKey.set(k, f);
      }
      const deduped = Array.from(byKey.values());
      onChange(applyOrder(deduped).map((f, i) => ({ ...f, order: i + 1 })));
    } else if (Array.isArray(order) && order.length) {
      // Reorder-only save from Bulk add.
      onChange(applyOrder([...fields]).map((f, i) => ({ ...f, order: i + 1 })));
    }
    if (meta?.dateShifts !== undefined) {
      onDateShiftsChange?.(meta.dateShifts);
    }
    if (meta?.uniqueRowKeys !== undefined || meta?.uniqueRowAggregates !== undefined) {
      const nextAggregates =
        meta?.uniqueRowAggregates !== undefined
          ? meta.uniqueRowAggregates
          : uniqueRowAggregates;
      onUniqueImportChange?.({
        ...(meta?.uniqueRowKeys !== undefined ? { uniqueRowKeys: meta.uniqueRowKeys } : {}),
        ...(meta?.uniqueRowAggregates !== undefined
          ? { uniqueRowAggregates: meta.uniqueRowAggregates }
          : {}),
      });
      if (meta?.uniqueRowKeys !== undefined) onUniqueRowKeysChange?.(meta.uniqueRowKeys);
      // Preset/page fields: attach date columns when Unique import has count + Max all day.
      const { countTargetKey, sumTargetKey } = focusDateTargetsFromAggregates(nextAggregates);
      if (countTargetKey || sumTargetKey) {
        const updatedById = new Map(updatedFields.map((f) => [f.id, f]));
        const gone = new Set(removedIds);
        const listForEnsure = hasFieldEdits
          ? applyOrder(
              [...fields.map((f) => updatedById.get(f.id) || f), ...newFields].filter(
                (f) => !gone.has(f.id),
              ),
            )
          : fields;
        const { fields: ensured, changed } = ensureFocusDateFields(listForEnsure, {
          countTargetKey,
          sumTargetKey,
        });
        if (changed) onChange(ensured.map((f, i) => ({ ...f, order: i + 1 })));
      }
    }
    closeBulk();
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setForm(emptyFieldForm());
    setError('');
  };

  const examFieldOptions = (examSourceFields || [])
    .filter((f) => f?.key)
    .map((f) => ({ value: f.key, label: f.label || f.key }));

  const handleSave = createExamFieldSaveHandler({
    form,
    fields,
    isEditing,
    needsOptions,
    isChoiceField,
    needsFormula,
    allowUnique,
    reservedKeys,
    examFieldOptions,
    setError,
    onChange,
    closeEditor,
  });

  const handleDelete = async (id) => {
    const target = fields.find((f) => f.id === id);
    if (!target) return;
    if (lockedKeySet.has(String(target.key))) {
      setError(`“${target.label}” is a fixed column and cannot be deleted.`);
      return;
    }
    const message = deleteConfirm ? deleteConfirm(target) : `Delete field "${target.label}"?`;
    const ok = await confirm({ title: 'Delete field?', message, confirmLabel: 'Delete field', destructive: true });
    if (!ok) return;
    onChange(
      fields
        .filter((f) => f.id !== id && !(isLinkedField(f) && f.linkedFrom.fieldKey === target.key))
        .map((f, i) => ({
          ...f,
          order: i + 1,
          sameAsFieldKey: f.sameAsFieldKey === target.key ? '' : f.sameAsFieldKey,
        }))
    );
  };

  const exitSelectMode = () => {
    setSelectMode(false);
    setSelectedIds(new Set());
  };
  const toggleSelected = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const handleDeleteSelected = async () => {
    const targets = fields.filter((f) => selectedIds.has(f.id));
    if (targets.length === 0) return;
    const lockedTargets = targets.filter((t) => lockedKeySet.has(String(t.key)));
    if (lockedTargets.length) {
      setError(
        `Fixed columns cannot be deleted: ${lockedTargets.map((t) => t.label || t.key).join(', ')}.`,
      );
      return;
    }
    const notes = [...new Set(targets.map((t) => (deleteConfirm ? deleteConfirm(t) : '')).filter(Boolean))];
    const names = targets.slice(0, 5).map((t) => `"${t.label}"`).join(', ') + (targets.length > 5 ? ` and ${targets.length - 5} more` : '');
    const message = deleteConfirm && notes.length
      ? `Delete ${targets.length} fields (${names})?\n\n${notes.slice(0, 3).join('\n\n')}`
      : `Delete ${targets.length} field${targets.length === 1 ? '' : 's'}: ${names}?`;
    const ok = await confirm({
      title: `Delete ${targets.length} field${targets.length === 1 ? '' : 's'}?`,
      message,
      confirmLabel: `Delete ${targets.length}`,
      destructive: true,
    });
    if (!ok) return;
    const removedKeys = new Set(targets.map((t) => t.key));
    onChange(
      fields
        .filter((f) => !selectedIds.has(f.id) && !(isLinkedField(f) && removedKeys.has(f.linkedFrom.fieldKey)))
        .map((f, i) => ({
          ...f,
          order: i + 1,
          sameAsFieldKey: removedKeys.has(f.sameAsFieldKey) ? '' : f.sameAsFieldKey,
        })),
    );
    exitSelectMode();
  };

  const reorderFields = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    const fromIndex = fields.findIndex((f) => f.id === fromId);
    const toIndex = fields.findIndex((f) => f.id === toId);
    if (fromIndex < 0 || toIndex < 0) return;
    const copy = [...fields];
    const [item] = copy.splice(fromIndex, 1);
    copy.splice(toIndex, 0, item);
    onChange(copy.map((f, i) => ({ ...f, order: i + 1 })));
  };

  // Field form. Drawer: replaces the list. Page: opens in a modal over the list.
  const handleOpenGroups = () => { closeEditor(); setGroupsOpen(true); };
  const fieldEditor = (
    <ExamFieldEditorForm
      form={form}
      setForm={setForm}
      error={error}
      setError={setError}
      formId={formId}
      isEditing={isEditing}
      isPage={isPage}
      onSave={handleSave}
      onCancel={closeEditor}
      onOpenGroups={handleOpenGroups}
      allowUnique={allowUnique}
      fields={fields}
      lookupSources={lookupSources}
      examSourceFields={examSourceFields}
    />
  );

  const fieldEditorModal =
    isPage && editorOpen
      ? createPortal(
          <div
            className="efb-field-modal-overlay"
            onClick={closeEditor}
            role="presentation"
          >
            <div
              className="efb-field-modal"
              role="dialog"
              aria-modal="true"
              aria-label={isEditing ? `Edit ${form.label || 'field'}` : 'New field'}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="efb-field-modal-head">
                <div className="efb-field-modal-title">
                  {isEditing ? <Pencil size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
                  <span>
                    {isEditing ? (
                      <>
                        Editing <strong>{form.label || 'field'}</strong>
                      </>
                    ) : (
                      <>
                        New <strong>{typeLabel(form.dataType)}</strong> field
                      </>
                    )}
                  </span>
                </div>
              </div>
              {fieldEditor}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div
        className={isPage ? 'exams-field-builder-host' : 'exams-drawer-overlay'}
        onClick={isPage ? undefined : onClose}
      >
        <Shell
          ref={rootRef}
          className={isPage ? 'exams-field-builder exams-field-builder--page' : 'exams-drawer exams-field-builder'}
          onClick={(e) => e.stopPropagation()}
          {...(isPage
            ? { 'aria-label': 'Field builder' }
            : { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Field builder' })}
        >
          {!isPage && (
          <div className="exams-drawer-header exams-drawer-header-compact">
            <div className="exams-field-header-text">
              <h2 className="exams-drawer-title">
                <Settings2 size={16} className="exams-drawer-title-icon" />
                <span>{editorOpen ? (isEditing ? 'Edit field' : 'New field') : title}</span>
              </h2>
              {!editorOpen && (
                <p className="exams-field-header-sub">
                  {subtitle ??
                    (fields.length === 0
                      ? 'Pick a type to add to the create form'
                      : `${fields.length} custom field${fields.length === 1 ? '' : 's'}`)}
                </p>
              )}
            </div>
            <button
              type="button"
              className="exams-drawer-close compact"
              onClick={editorOpen ? closeEditor : onClose}
              title={editorOpen ? 'Back' : 'Close'}
              aria-label={editorOpen ? 'Back' : 'Close'}
            >
              {isPage ? <ArrowLeft size={16} /> : <X size={16} />}
            </button>
          </div>
          )}

          {!editorOpen || isPage ? (
            <>
              <div
                ref={isPage ? setSplitEl : undefined}
                className={`exams-drawer-body exams-field-list-body${isPage ? ' efb-split' : ''}`}
              >
                <EfbPageRail
                  isPage={isPage}
                  groupSections={groupSections}
                  hasDetails={hasDetails}
                  showDetails={showDetails}
                  activeItem={activeItem}
                  activeGroup={activeGroup}
                  setActiveGroup={setActiveGroup}
                  setFieldSearch={setFieldSearch}
                  detailsLabel={detailsLabel}
                  detailsAlert={detailsAlert}
                  railExtra={railExtra}
                  presetSources={presetSources}
                  openImportFromPreset={openImportFromPreset}
                />
                <ExamFieldListPanel
                  isPage={isPage}
                  showDetails={showDetails}
                  topSlot={topSlot}
                  fields={fields}
                  visibleFields={visibleFields}
                  isFiltered={isFiltered}
                  fieldSearch={fieldSearch}
                  setFieldSearch={setFieldSearch}
                  searchQuery={searchQuery}
                  dragFieldId={dragFieldId}
                  setDragFieldId={setDragFieldId}
                  dragOverFieldId={dragOverFieldId}
                  setDragOverFieldId={setDragOverFieldId}
                  reorderFields={reorderFields}
                  selectMode={selectMode}
                  setSelectMode={setSelectMode}
                  selectedIds={selectedIds}
                  setSelectedIds={setSelectedIds}
                  toggleSelected={toggleSelected}
                  exitSelectMode={exitSelectMode}
                  handleDeleteSelected={handleDeleteSelected}
                  handleDelete={handleDelete}
                  activeItem={activeItem}
                  activeImportPresetId={activeImportPresetId}
                  typesOpen={typesOpen}
                  enableFromExam={enableFromExam}
                  openCreate={openCreate}
                  openEdit={openEdit}
                  openBulk={openBulk}
                  showCallingStatusCounts={showCallingStatusCountsForView(
                    currentView,
                    onCallingStatusCountsChange,
                  )}
                  openCallingStatusCounts={() => setCallingCountsOpen(true)}
                  openAddMenu={openAddMenu}
                  setGroupsOpen={setGroupsOpen}
                  openImportFromPreset={openImportFromPreset}
                  onLoadPreset={onLoadPreset}
                  loadPresetBusy={loadPresetBusy}
                  fieldMeta={fieldMeta}
                  presetSources={presetSources}
                  currentServiceValue={currentServiceValue}
                  usedBy={usedBy}
                />
              </div>
              {footer && <div className={footerClass}>{footer}</div>}
            </>
          ) : (
            fieldEditor
          )}
        </Shell>
      </div>
      {fieldEditorModal}
      {groupsOpen && (
        <ColumnGroupsModal
          fields={fields}
          onClose={() => setGroupsOpen(false)}
          onSave={(next) => onChange(next)}
        />
      )}
      {bulkOpen && (
        <BulkFieldsModal
          fields={fields}
          reservedKeys={reservedKeys}
          allowUnique={allowUnique}
          {...bulkModalProps}
          examSourceFields={examSourceFields}
          examId={examId}
          currentView={currentView}
          presetSources={presetSources}
          sourcesEmptyHint={sourcesEmptyHint}
          autoOpenImport={bulkAutoImport}
          initialImportPresetId={bulkImportPresetId}
          currentServiceValue={currentServiceValue}
          dateShifts={dateShifts}
          enableDateShifts={enableDateShifts}
          hiddenExamDayShiftIds={hiddenExamDayShiftIds}
          uniqueRowKeys={uniqueRowKeys}
          uniqueRowAggregates={uniqueRowAggregates}
          onUniqueImportChange={onUniqueImportChange}
          callingStatusCounts={callingStatusCounts}
          onCallingStatusCountsChange={onCallingStatusCountsChange}
          workingContext={bulkWorkingContext || bulkModalProps?.workingContext || ''}
          onClose={closeBulk}
          onAdd={handleBulkAdd}
          onFieldRemoved={(fieldId) => {
            const id = String(fieldId || '').trim();
            if (!id) return;
            onChange(
              fields
                .filter((f) => String(f.id) !== id)
                .map((f, i) => ({ ...f, order: i + 1 })),
            );
          }}
        />
      )}
      <CallingStatusCountsModal
        open={callingCountsOpen}
        pageFields={fields}
        initialCounts={callingStatusCounts}
        onClose={() => setCallingCountsOpen(false)}
        onSave={(rules) => {
          const next = normalizeCallingStatusCounts(rules) || [];
          onCallingStatusCountsChange?.(next);
          setCallingCountsOpen(false);
        }}
      />
    </>
  );
};
