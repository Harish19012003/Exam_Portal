import { useConfirm } from '../../feedback';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Settings2,
  Plus,
  X,
  Pencil,
  Trash2,
  GripVertical,
  Type,
  Hash,
  Calendar,
  List,
  ToggleLeft,
  Link2,
  Image,
  Paperclip,
  Star,
  Percent,
  Mail,
  Phone,
  Code2,
  Tags,
  Circle,
  Sigma,
  Layers,
  Rows3,
  Clock,
  BadgeCheck,
  SquareCheck,
  ListPlus,
  Download,
  Search,
  Copy,
  LayoutGrid,
  FileText,
  GitBranch,
  Database,
  KeyRound,
  Asterisk,
  Wand2,
} from 'lucide-react';
import {
  EXAM_FIELD_TYPES,
  AUTO_FILL_OPTIONS,
  OPTIONS_FIELD_TYPES,
  CHOICE_FIELD_TYPES,
  DATE_LINK_TYPES,
  PHONE_VALIDATION_PRESETS,
  UNIQUE_FIELD_TYPES,
  emptyFieldForm,
  emptyPhoneValidation,
  emptySequenceConfig,
  normalizeSequenceConfig,
  editorDataTypeForField,
  isSmartPickField,
  isValidRegexPattern,
  slugifyKey,
  normalizeFieldKey,
  isValidFieldKey,
  loadConfigDropdownLists,
  getConfigListOptions,
  getDateLinkCandidates,
} from './examFieldTypes';
import { TagMultiPicker } from './TagMultiPicker';
import {
  deviceMasterViewLabel,
  examViewLabel,
  importedSourceLabel,
  isDeviceMasterViewKey,
  isSharedImportedField,
  sourceNameInitials,
} from '@exam-view/shared';
import { isCombinedField } from './examCombinedFields';
import { isSummaryField, summaryChipText } from './examSummaryFields';
import { FIELD_GROUP_ALL, FIELD_GROUP_DETAILS, buildFieldGroups } from './fieldGroups';
import { SCHEDULE_ROLE_OPTIONS } from './examDateWindow';
import { isLinkedField, isTableSourceField, linkedFieldsOf, listLookupSources } from './tableLookupApi';
import { SearchableSelect } from './SearchableSelect';
import { BulkFieldsModal } from './BulkFieldsModal';
import { ColumnGroupsModal } from './ColumnGroupsModal';
import { humanizeGroup } from './tableLookupApi';
import { ensureFocusDateFields } from './dateShiftsConfig';
import { focusDateTargetsFromAggregates } from './examUniqueRows';

const TYPE_ICONS = {
  text: Type,
  code: Code2,
  mono: Code2,
  email: Mail,
  phone: Phone,
  number: Hash,
  currency: Hash,
  date: Calendar,
  datetime: Calendar,
  time: Clock,
  dropdown: List,
  multiselect: List,
  status: BadgeCheck,
  tags: Tags,
  boolean: ToggleLeft,
  checkbox: SquareCheck,
  dot: Circle,
  progress: Percent,
  rating: Star,
  link: Link2,
  image: Image,
  attachment: Paperclip,
  icon: Image,
  formula: Sigma,
  composite: Layers,
  combined: Layers,
  summary: Rows3,
  linked: Link2,
  fromExam: Copy,
  lookup: Database,
};

/** Icons for the page-mode rail groups (see fieldGroups.js `kind`). */
const GROUP_ICONS = {
  all: LayoutGrid,
  own: FileText,
  source: Link2,
  dependency: GitBranch,
  phone: Phone,
  linked: Link2,
  table: Database,
  config: List,
  tags: Tags,
  exam: Copy,
  formula: Sigma,
  combined: Layers,
  summary: Rows3,
  same: Wand2,
  unique: KeyRound,
  required: Asterisk,
};

/**
 * Keep the Linked value fields of one table-column field in step with its ticked columns:
 * add one (right after the field) for each newly ticked column, drop the ones unticked.
 * Linked fields hold no data of their own, so removing one loses nothing.
 */
const syncLinkedFields = (list, source, wantedColumns, columnLabels) => {
  const wanted =
    source.dataType === 'smartPick' || source.optionsSource === 'table' ? wantedColumns : [];
  const kept = list.filter((f) => !(isLinkedField(f) && f.linkedFrom.fieldKey === source.key && !wanted.includes(f.linkedFrom.column)));
  const have = new Set(linkedFieldsOf(kept, source.key).map((f) => f.linkedFrom.column));
  const taken = new Set(kept.map((f) => f.key));
  const added = wanted
    .filter((column) => !have.has(column))
    .map((column) => {
      let key = normalizeFieldKey(`${source.key}_${column}`).slice(0, 60) || 'linked';
      for (let n = 2; taken.has(key); n += 1) key = `${key.replace(/_\d+$/, '')}_${n}`;
      taken.add(key);
      return {
        id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        label: columnLabels[column] || column,
        key,
        dataType: 'linked',
        required: false,
        options: [],
        optionsSource: 'manual',
        configListId: '',
        allowMultiple: false,
        autoFill: 'none',
        layout: 'full',
        sameAsFieldKey: '',
        sameAsDefaultOn: true,
        linkedFrom: { fieldKey: source.key, column },
      };
    });
  if (added.length === 0 && kept.length === list.length) return list;
  const at = kept.findIndex((f) => f.id === source.id);
  const lastLinked = kept.reduce((n, f, i) => (isLinkedField(f) && f.linkedFrom.fieldKey === source.key ? i : n), at);
  const result = [...kept.slice(0, Math.max(at, lastLinked) + 1), ...added, ...kept.slice(Math.max(at, lastLinked) + 1)];
  return result.map((f, i) => ({ ...f, order: i + 1 }));
};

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
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [importMenuPos, setImportMenuPos] = useState(null);
  const importMenuRef = useRef(null);
  const importTriggerRef = useRef(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [lookupSources, setLookupSources] = useState([]);
  const [fieldSearch, setFieldSearch] = useState('');
  // Multi-select mode for deleting several fields with one confirmation.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const rootRef = useRef(null);
  const [splitEl, setSplitEl] = useState(null);

  // Page mode: size the rail + list to exactly fill the visible area down to the Save bar / footer.
  useLayoutEffect(() => {
    const host = rootRef.current;
    if (!isPage || !splitEl || !host) return undefined;
    const findScroller = (el) => {
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const { overflowY } = getComputedStyle(n);
        if ((overflowY === 'auto' || overflowY === 'scroll') && n.scrollHeight > 0) return n;
      }
      return null;
    };
    const scroller = findScroller(host);
    const page = host.closest('.settings-page') || host.parentElement;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (window.matchMedia('(max-width: 768px)').matches) {
          host.style.removeProperty('--efb-split-max');
          return;
        }
        const split = splitEl.getBoundingClientRect();
        // Everything that must stay visible under the list: Save bar, card border, page padding.
        const pageBottom = page ? page.getBoundingClientRect().bottom : split.bottom;
        let viewTop = 0;
        let viewHeight = window.innerHeight;
        let scrollTop = window.scrollY;
        let padBottom = 0;
        if (scroller) {
          const r = scroller.getBoundingClientRect();
          viewTop = r.top;
          viewHeight = scroller.clientHeight;
          scrollTop = scroller.scrollTop;
          padBottom = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
        }
        const topInContent = split.top - viewTop + scrollTop;
        const below = Math.max(0, pageBottom - split.bottom) + padBottom;
        const avail = Math.floor(viewHeight - topInContent - below);
        host.style.setProperty('--efb-split-max', `${Math.max(360, avail)}px`);
      });
    };
    fit();
    window.addEventListener('resize', fit);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : null;
    if (ro) {
      if (scroller) ro.observe(scroller);
      if (page) ro.observe(page);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', fit);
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
  const isSmartPick = form.dataType === 'smartPick';
  const needsOptions = OPTIONS_FIELD_TYPES.has(form.dataType);
  const isChoiceField = CHOICE_FIELD_TYPES.has(form.dataType);
  const needsFormula = form.dataType === 'formula';
  const isDateLinkable = DATE_LINK_TYPES.has(form.dataType);
  const configLists = loadConfigDropdownLists();
  const configListOptions = configLists.map((l) => ({
    value: l.id,
    label: `${l.name} (${(l.options || []).length})`,
  }));
  const lookupColumns = lookupSources.find((t) => t.table === form.lookupTable)?.columns || [];
  // Linked value: the table-column fields it can read from, and that table's columns.
  const linkSourceFields = fields.filter((f) => isTableSourceField(f) && f.id !== form.id);
  const linkSource = linkSourceFields.find((f) => f.key === form.linkedFieldKey);
  const linkColumns = lookupSources.find((t) => t.table === linkSource?.tableSource?.table)?.columns || [];
  const examFieldOptions = (examSourceFields || [])
    .filter((f) => f?.key)
    .map((f) => ({ value: f.key, label: f.label || f.key }));
  const previewConfigOptions =
    form.optionsSource === 'config' && form.configListId
      ? getConfigListOptions(form.configListId)
      : [];
  const manualDefaultOptions = String(form.optionsText || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const defaultValueChoices =
    (form.optionsSource || 'manual') === 'manual'
      ? manualDefaultOptions
      : form.optionsSource === 'config'
        ? previewConfigOptions
        : [];
  const dateLinkOptions = [
    { value: '', label: 'None' },
    ...getDateLinkCandidates(fields, form.id).map((f) => ({
      value: f.key,
      label: f.label,
    })),
  ];

  // Add Date Total Center / Date Max All Day when Unique import gains count / Max-all-day.
  // Do not depend on `fields` — re-running after a delete was undeleting those columns.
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
    if (!isPage) document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      if (!isPage) document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, editorOpen, bulkOpen, onClose, isPage]);

  // Page mode: bring the inline field editor into view where it opened (list stays in place).
  useEffect(() => {
    if (!isPage || !open || !editorOpen) return;
    const el = rootRef.current?.querySelector('.efb-inline-editor');
    el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    el?.querySelector('input:not([type="hidden"]), select, textarea')?.focus({ preventScroll: true });
  }, [isPage, open, editorOpen, form.id]);

  // Tables a field can read options from (table lookup, phone match, or linked value editor).
  const wantsLookupSources =
    open &&
    editorOpen &&
    (isSmartPick ||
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

  useLayoutEffect(() => {
    if (!importMenuOpen || !importTriggerRef.current) {
      setImportMenuPos(null);
      return undefined;
    }
    const place = () => {
      const r = importTriggerRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.min(340, Math.max(260, window.innerWidth - 24));
      const left = Math.max(12, Math.min(r.left, window.innerWidth - width - 12));
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const maxHeight = Math.max(160, Math.min(320, Math.max(below, above)));
      const openUp = below < 200 && above > below;
      setImportMenuPos(
        openUp
          ? { left, width, bottom: window.innerHeight - r.top + 6, maxHeight }
          : { left, width, top: r.bottom + 6, maxHeight },
      );
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [importMenuOpen]);

  useEffect(() => {
    if (!importMenuOpen) return undefined;
    const onPointer = (e) => {
      const t = e.target;
      if (importMenuRef.current?.contains(t) || importTriggerRef.current?.contains(t)) return;
      setImportMenuOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setImportMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [importMenuOpen]);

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
    if (isSharedImportedField(field)) {
      parts.push(
        `Shared from ${importedSourceLabel(field, { presets: presetSources, preferredService: currentServiceValue })}`,
      );
    }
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

  const searchBox = (
    <div className={`exams-field-list-search${isPage ? ' exams-field-list-search--inline' : ''}`}>
      <Search size={14} strokeWidth={2.2} aria-hidden="true" />
      <input
        type="search"
        value={fieldSearch}
        onChange={(e) => setFieldSearch(e.target.value)}
        placeholder="Search fields…"
        aria-label="Search fields"
        autoComplete="off"
      />
      {fieldSearch && (
        <button
          type="button"
          className="exams-field-list-search-clear"
          onClick={() => setFieldSearch('')}
          aria-label="Clear search"
          title="Clear"
        >
          <X size={13} />
        </button>
      )}
    </div>
  );

  const groupIcon = (kind) => GROUP_ICONS[kind] || Layers;
  // Page mode always lists "Imported from" when other presets exist, so the shortcut is reachable.
  const canImportPreset = isPage && Array.isArray(presetSources) && presetSources.length > 0;
  const railSections =
    canImportPreset && !groupSections.some((sec) => sec.id === 'imported')
      ? [
          ...groupSections.slice(0, 1),
          { id: 'imported', title: 'Imported from', items: [] },
          ...groupSections.slice(1),
        ]
      : groupSections;
  const rail = isPage ? (
    <nav className="efb-rail" aria-label="Field groups">
      {hasDetails && (
        <div className="efb-rail-section">
          <button
            type="button"
            className={`efb-rail-item${showDetails ? ' is-active' : ''}`}
            aria-current={showDetails ? 'page' : undefined}
            onClick={() => setActiveGroup(FIELD_GROUP_DETAILS)}
          >
            <Settings2 size={15} aria-hidden="true" />
            <span className="efb-rail-label">{detailsLabel}</span>
            {detailsAlert && <span className="efb-rail-alert" title="Needs attention" aria-label="Needs attention">!</span>}
          </button>
        </div>
      )}
      {railExtra}
      {railSections.map((sec) => (
        <div key={sec.id} className="efb-rail-section">
          <div className="efb-rail-title">{sec.title}</div>
          {sec.items.map((it) => {
            const Icon = groupIcon(it.kind);
            const active = !showDetails && activeItem?.id === it.id;
            return (
              <button
                key={it.id}
                type="button"
                className={`efb-rail-item${active ? ' is-active' : ''}${it.kind === 'source' ? ' is-source' : ''}`}
                aria-current={active ? 'page' : undefined}
                title={it.hint || it.label}
                onClick={() => {
                  setActiveGroup(it.id);
                  setFieldSearch('');
                }}
              >
                <Icon size={15} aria-hidden="true" />
                <span className="efb-rail-label">{it.label}</span>
                <span className="efb-rail-count">{it.ids.size}</span>
              </button>
            );
          })}
          {sec.id === 'imported' && canImportPreset && (
            <div className="efb-rail-import">
              <button
                ref={importTriggerRef}
                type="button"
                className={`efb-rail-item efb-rail-action${importMenuOpen ? ' is-open' : ''}`}
                onClick={() => setImportMenuOpen((v) => !v)}
                aria-haspopup="listbox"
                aria-expanded={importMenuOpen}
                title="Import shared fields from another field preset"
              >
                <Plus size={15} aria-hidden="true" />
                <span className="efb-rail-label">Import from preset</span>
              </button>
              {importMenuOpen &&
                importMenuPos &&
                createPortal(
                  <div
                    ref={importMenuRef}
                    className="efb-rail-import-menu"
                    role="listbox"
                    aria-label="Choose a preset to import"
                    style={{
                      left: importMenuPos.left,
                      width: importMenuPos.width,
                      maxHeight: importMenuPos.maxHeight,
                      ...(importMenuPos.top != null
                        ? { top: importMenuPos.top }
                        : { bottom: importMenuPos.bottom }),
                    }}
                  >
                    <div className="efb-rail-import-hint">Choose a preset</div>
                    {(presetSources || []).map((p) => {
                      const count = p.fieldCount ?? p.fields?.length ?? 0;
                      const page = isDeviceMasterViewKey(p.view)
                        ? deviceMasterViewLabel(p.view)
                        : examViewLabel(p.view);
                      const subParts = [p.serviceValue, page].filter(Boolean);
                      if (count) subParts.push(`${count} field${count === 1 ? '' : 's'}`);
                      const sub = subParts.join(' · ');
                      return (
                        <button
                          key={p.id}
                          type="button"
                          role="option"
                          className="efb-rail-import-option"
                          onClick={() => openImportFromPreset(p.id)}
                          title={p.name}
                        >
                          <span className="efb-rail-import-name">{p.name || 'Untitled preset'}</span>
                          {sub ? <span className="efb-rail-import-meta">{sub}</span> : null}
                        </button>
                      );
                    })}
                  </div>,
                  document.body,
                )}
            </div>
          )}
        </div>
      ))}
    </nav>
  ) : null;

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
      fillColumns: linkedFieldsOf(fields, field.key).map((f) => f.linkedFrom.column),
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
      sequence: normalizeSequenceConfig(field.sequence || emptySequenceConfig()),
    });
    setError('');
    setEditorOpen(true);
  };

  // Rail shortcut: Bulk add with Import open on a chosen preset (or first if none picked).
  const openImportFromPreset = (presetId = '') => {
    setImportMenuOpen(false);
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

  const parseOptions = (text) =>
    String(text || '')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

  const handleSave = (e) => {
    e.preventDefault();
    const label = form.label.trim();
    if (!label) {
      setError('Field label is required.');
      return;
    }

    const optionsSource =
      form.dataType === 'smartPick'
        ? 'table'
        : form.dataType === 'phone' && form.lookupTable && form.lookupColumn
          ? 'table'
          : isChoiceField || form.dataType === 'tags'
            ? form.optionsSource || 'manual'
            : 'manual';

    if (form.dataType === 'phone' && (form.lookupTable || form.lookupColumn) && (!form.lookupTable || !form.lookupColumn)) {
      setError('Choose the table and match column for phone lookup, or clear both.');
      return;
    }

    let options = [];
    if (needsOptions) {
      if (optionsSource === 'config') {
        if (!form.configListId) {
          setError('Select a Config dropdown list.');
          return;
        }
        options = getConfigListOptions(form.configListId);
        if (options.length === 0) {
          setError('Selected Config list has no options.');
          return;
        }
      } else if (optionsSource === 'table') {
        if (!form.lookupTable || !form.lookupColumn) {
          setError('Choose the table and column to read options from.');
          return;
        }
      } else if (optionsSource === 'userTags') {
        if (!Array.isArray(form.userTagIds) || form.userTagIds.length === 0) {
          setError('Select at least one tag. The dropdown will list people with those tags.');
          return;
        }
      } else {
        options = parseOptions(form.optionsText);
        if (options.length === 0) {
          setError('Add at least one option (one per line).');
          return;
        }
      }
    }

    if (form.dataType === 'linked' && (!form.linkedFieldKey || !form.linkedColumn)) {
      setError('Choose the field to read from and which of its columns to show.');
      return;
    }

    if (form.dataType === 'fromExam') {
      if (!examFieldOptions.length) {
        setError('“From exam” is only available on a center list (needs exam fields).');
        return;
      }
      if (!form.examFieldKey) {
        setError('Choose which exam field to show on every center row.');
        return;
      }
    }

    if (needsFormula && !form.formula.trim()) {
      setError('Formula expression is required.');
      return;
    }

    if (form.dataType === 'phone' && form.phoneValidation?.mode === 'custom') {
      const pattern = String(form.phoneValidation.pattern || '').trim();
      if (!pattern) {
        setError('Enter a custom regex pattern for phone validation.');
        return;
      }
      if (!isValidRegexPattern(pattern)) {
        setError('Custom phone regex is invalid.');
        return;
      }
    }

    // Key is locked after create — editing keeps the existing key forever
    const existing = isEditing ? fields.find((f) => f.id === form.id) : null;
    const key = isEditing
      ? existing?.key || normalizeFieldKey(form.key) || slugifyKey(label)
      : normalizeFieldKey(form.key) || slugifyKey(label);

    if (!isValidFieldKey(key)) {
      setError('Key must start with a letter and use only a–z, 0–9, underscore.');
      return;
    }

    // Reserved keys only block new fields (editing keeps the existing key).
    if (!isEditing && (key === 'id' || key.startsWith('sys_') || reservedKeys.includes(key))) {
      setError('This key is reserved. Please choose another.');
      return;
    }

    const duplicateKey = fields.some((f) => f.id !== form.id && f.key === key);
    const duplicateLabel = fields.some(
      (f) => f.id !== form.id && f.label.toLowerCase() === label.toLowerCase(),
    );
    if (duplicateKey) {
      setError('A field with this key already exists.');
      return;
    }
    if (duplicateLabel) {
      setError('A field with this label already exists.');
      return;
    }

    // Dropdown / Smart pick = one value; Multiselect dropdown / Tags = many.
    const allowMultiple =
      form.dataType === 'multiselect' || form.dataType === 'tags'
        ? true
        : form.dataType === 'dropdown' || form.dataType === 'status' || form.dataType === 'smartPick'
          ? false
          : isChoiceField
            ? Boolean(form.allowMultiple)
            : false;
    const canLinkDate = DATE_LINK_TYPES.has(form.dataType);

    const phoneValidation =
      form.dataType === 'phone'
        ? {
          mode: form.phoneValidation?.mode || 'none',
          pattern:
            form.phoneValidation?.mode === 'custom'
              ? String(form.phoneValidation.pattern || '').trim()
              : '',
          message: String(form.phoneValidation?.message || '').trim(),
        }
        : undefined;

    const supportsDefault =
      needsOptions &&
      (optionsSource === 'manual' || optionsSource === 'config') &&
      !(form.autoFill && form.autoFill !== 'none');
    let defaultValue = supportsDefault ? String(form.defaultValue || '').trim() : '';
    if (defaultValue) {
      const optionList =
        optionsSource === 'config' ? getConfigListOptions(form.configListId) : options;
      if (!optionList.includes(defaultValue)) defaultValue = '';
    }

    const isSequence = form.dataType === 'sequence';
    const sequence = isSequence
      ? normalizeSequenceConfig(form.sequence || emptySequenceConfig())
      : undefined;

    const payload = {
      label,
      key,
      dataType: form.dataType,
      required:
        form.dataType === 'linked' ||
          form.dataType === 'fromExam' ||
          isSequence ||
          (form.autoFill && form.autoFill !== 'none')
          ? false
          : form.required,
      linkedFrom:
        form.dataType === 'linked' ? { fieldKey: form.linkedFieldKey, column: form.linkedColumn } : undefined,
      examFieldKey: form.dataType === 'fromExam' ? form.examFieldKey : undefined,
      scheduleRole:
        DATE_LINK_TYPES.has(form.dataType) && (form.scheduleRole === 'start' || form.scheduleRole === 'end')
          ? form.scheduleRole
          : undefined,
      ...(allowUnique
        ? {
            unique: isSequence
              ? true
              : UNIQUE_FIELD_TYPES.has(form.dataType) && Boolean(form.unique),
          }
        : {}),
      options: optionsSource === 'manual' ? options : [],
      optionsSource,
      configListId: optionsSource === 'config' ? form.configListId : '',
      userTagIds: optionsSource === 'userTags' ? (form.userTagIds || []).map(String) : [],
      lookupGroup: optionsSource === 'table' ? fields.find((f) => f.id === form.id)?.lookupGroup : undefined,
      tableSource:
        optionsSource === 'table'
          ? {
            table: form.lookupTable,
            column: form.lookupColumn,
            ...(form.lookupDetail ? { detailColumn: form.lookupDetail } : {}),
          }
          : undefined,
      allowMultiple,
      formula: needsFormula ? form.formula.trim() : undefined,
      summary: form.dataType === 'summary' ? existing?.summary : undefined,
      autoFill: isSequence ? 'none' : form.autoFill || 'none',
      layout: form.layout || 'full',
      sameAsFieldKey: canLinkDate ? form.sameAsFieldKey || '' : '',
      sameAsDefaultOn: canLinkDate ? form.sameAsDefaultOn !== false : true,
      ...(defaultValue
        ? { defaultValue: allowMultiple ? [defaultValue] : defaultValue }
        : { defaultValue: undefined }),
      ...(phoneValidation ? { phoneValidation } : { phoneValidation: undefined }),
      ...(sequence ? { sequence } : { sequence: undefined }),
    };

    const savedField = isEditing
      ? { ...fields.find((f) => f.id === form.id), ...payload }
      : {
        id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ...payload,
        order: fields.length + 1,
      };
    let base = isEditing ? fields.map((f) => (f.id === form.id ? savedField : f)) : [...fields, savedField];
    // Only one Schedule start / Schedule end across the field list.
    if (payload.scheduleRole === 'start' || payload.scheduleRole === 'end') {
      base = base.map((f) =>
        f.id !== savedField.id && f.scheduleRole === payload.scheduleRole
          ? { ...f, scheduleRole: undefined }
          : f,
      );
    }
    // Table-column / phone-match fields can fill other fields from the same source row (Linked values).
    const phoneLookupColumns =
      form.dataType === 'phone'
        ? lookupSources.find((t) => t.table === form.lookupTable)?.columns || []
        : lookupColumns;
    const columnLabels = Object.fromEntries(phoneLookupColumns.map((c) => [c.key, c.label]));
    const canSyncLinked =
      optionsSource === 'table' &&
      (form.dataType === 'smartPick' ||
        form.dataType === 'phone' ||
        isChoiceField ||
        form.dataType === 'tags');
    onChange(
      form.dataType === 'linked'
        ? base
        : syncLinkedFields(base, savedField, canSyncLinked ? form.fillColumns || [] : [], columnLabels),
    );
    closeEditor();
  };

  const handleDelete = async (id) => {
    const target = fields.find((f) => f.id === id);
    if (!target) return;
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

  // Field form. Drawer: replaces the list. Page: renders inline under the edited row (or at the
  // top of the list for a new field) so the rail and list never go away.
  const fieldEditor = (
    <form className="exams-drawer-form" onSubmit={handleSave}>
      <div className="exams-drawer-body">
        {error && <div className="exams-form-error">{error}</div>}

        <div className="exams-form-group">
          <label htmlFor={`${formId}-label`}>Label</label>
          <input
            id={`${formId}-label`}
            type="text"
            value={form.label}
            onChange={(e) => {
              const nextLabel = e.target.value;
              setForm((p) => {
                const next = { ...p, label: nextLabel };
                // Auto-fill key from label until the user edits the key (create only)
                if (!isEditing && !p.keyTouched) {
                  next.key = slugifyKey(nextLabel);
                }
                return next;
              });
              if (error) setError('');
            }}
            placeholder="e.g. Exam Type"
            required
            autoFocus
          />
        </div>

        <div className="exams-form-group">
          <label htmlFor={`${formId}-key`}>
            Key{!isEditing ? ' *' : ''}
          </label>
          <input
            id={`${formId}-key`}
            type="text"
            value={form.key}
            onChange={(e) => {
              if (isEditing) return;
              // Allow typing underscores; full normalize runs on save
              const raw = e.target.value
                .toLowerCase()
                .replace(/[^a-z0-9_]/g, '_')
                .slice(0, 40);
              setForm((p) => ({
                ...p,
                key: raw,
                keyTouched: true,
              }));
              if (error) setError('');
            }}
            placeholder="e.g. exam_type"
            required={!isEditing}
            readOnly={isEditing}
            disabled={isEditing}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${formId}-key-hint`}
          />
          <p id={`${formId}-key-hint`} className="exams-field-key-hint">
            {isEditing
              ? 'Key is locked after create (used in SQL form values).'
              : 'Stable id for SQL — letters, numbers, underscore. Auto-filled from label.'}
          </p>
        </div>

        <SearchableSelect
          id={`${formId}-type`}
          label="Field type"
          value={form.dataType}
          options={EXAM_FIELD_TYPES}
          searchPlaceholder="Search field types…"
          onChange={(next) => {
            setForm((p) => ({
              ...p,
              dataType: next,
              allowMultiple:
                next === 'multiselect' || next === 'tags'
                  ? true
                  : next === 'dropdown' || next === 'status' || next === 'smartPick'
                    ? false
                    : p.allowMultiple,
              ...(next === 'smartPick'
                ? { optionsSource: 'table', allowMultiple: false }
                : p.dataType === 'smartPick' && next !== 'smartPick'
                  ? { optionsSource: 'manual' }
                  : {}),
              ...(next === 'sequence'
                ? {
                    sequence: normalizeSequenceConfig(p.sequence || emptySequenceConfig()),
                    unique: true,
                    required: false,
                    autoFill: 'none',
                  }
                : {}),
              sameAsFieldKey: DATE_LINK_TYPES.has(next) ? p.sameAsFieldKey : '',
              phoneValidation:
                next === 'phone'
                  ? p.phoneValidation || emptyPhoneValidation()
                  : emptyPhoneValidation(),
            }));
            if (error) setError('');
          }}
        />

        {form.dataType === 'phone' && (
          <div className="exams-options-block">
            <SearchableSelect
              id={`${formId}-phone-validation`}
              label="Phone validation"
              value={form.phoneValidation?.mode || 'none'}
              options={PHONE_VALIDATION_PRESETS}
              searchPlaceholder="Search rules…"
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  phoneValidation: {
                    mode: next,
                    pattern: next === 'custom' ? p.phoneValidation?.pattern || '' : '',
                    message: p.phoneValidation?.message || '',
                  },
                }))
              }
            />
            {(form.phoneValidation?.mode || 'none') !== 'none' &&
              form.phoneValidation?.mode !== 'custom' && (
                <p className="exams-config-empty-hint">
                  {
                    PHONE_VALIDATION_PRESETS.find(
                      (p) => p.value === form.phoneValidation?.mode,
                    )?.message
                  }
                </p>
              )}
            {form.phoneValidation?.mode === 'custom' && (
              <>
                <div className="exams-form-group">
                  <label htmlFor={`${formId}-phone-regex`}>Custom regex *</label>
                  <input
                    id={`${formId}-phone-regex`}
                    type="text"
                    value={form.phoneValidation?.pattern || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        phoneValidation: {
                          ...p.phoneValidation,
                          mode: 'custom',
                          pattern: e.target.value,
                        },
                      }))
                    }
                    placeholder="e.g. ^[6-9]\d{9}$"
                    spellCheck={false}
                    required
                  />
                </div>
                <div className="exams-form-group">
                  <label htmlFor={`${formId}-phone-msg`}>Error message</label>
                  <input
                    id={`${formId}-phone-msg`}
                    type="text"
                    value={form.phoneValidation?.message || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        phoneValidation: {
                          ...p.phoneValidation,
                          mode: 'custom',
                          message: e.target.value,
                        },
                      }))
                    }
                    placeholder="Shown when the number does not match"
                  />
                </div>
              </>
            )}
            <SearchableSelect
              id={`${formId}-phone-lookup-table`}
              label="Match from table (optional)"
              value={form.lookupTable || ''}
              options={[
                { value: '', label: 'No lookup' },
                ...lookupSources.map((t) => ({ value: t.table, label: t.label })),
              ]}
              searchPlaceholder="Search tables…"
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  lookupTable: next,
                  lookupColumn: '',
                  lookupDetail: '',
                  fillColumns: [],
                }))
              }
            />
            {form.lookupTable ? (
              <>
                <SearchableSelect
                  id={`${formId}-phone-lookup-column`}
                  label="Match column (phone number)"
                  value={form.lookupColumn || ''}
                  options={lookupColumns.map((c) => ({ value: c.key, label: c.label }))}
                  searchPlaceholder="Search columns…"
                  onChange={(next) => setForm((p) => ({ ...p, lookupColumn: next }))}
                />
                {form.lookupColumn ? (
                  <div className="exams-fill-columns">
                    <span className="exams-audit-label">Also fill from the same row (locked)</span>
                    <p className="exams-config-empty-hint">
                      When the number matches one row, these Linked values fill automatically and stay
                      live from the source table.
                    </p>
                    <div className="exams-fill-grid">
                      {lookupColumns
                        .filter((c) => c.key !== form.lookupColumn)
                        .map((c) => (
                          <label key={c.key} className="exams-check-row">
                            <input
                              type="checkbox"
                              checked={(form.fillColumns || []).includes(c.key)}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  fillColumns: e.target.checked
                                    ? [...(p.fillColumns || []), c.key]
                                    : (p.fillColumns || []).filter((k) => k !== c.key),
                                }))
                              }
                            />
                            <span>{c.label}</span>
                          </label>
                        ))}
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        )}

        {form.dataType === 'sequence' ? (
          <div className="exams-sequence-block">
            <div className="exams-sequence-preview" aria-live="polite">
              <span className="exams-sequence-preview-label">Next code</span>
              <code className="exams-sequence-preview-code">
                {String(form.sequence?.prefix || '')}
                {String(Number(form.sequence?.next) || 0).padStart(
                  Math.max(1, Number(form.sequence?.padLength) || 4),
                  '0',
                )}
              </code>
              <span className="exams-sequence-preview-hint">Assigned on create · locked afterward</span>
            </div>

            <div className="exams-form-group">
              <label htmlFor={`${formId}-seq-prefix`}>Prefix</label>
              <input
                id={`${formId}-seq-prefix`}
                type="text"
                value={form.sequence?.prefix ?? ''}
                maxLength={32}
                placeholder="CC"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    sequence: { ...(p.sequence || emptySequenceConfig()), prefix: e.target.value },
                  }))
                }
              />
            </div>

            <div className="exams-form-row exams-sequence-grid">
              <div className="exams-form-group">
                <label htmlFor={`${formId}-seq-start`}>Start at</label>
                <input
                  id={`${formId}-seq-start`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={form.sequence?.startAt ?? 1001}
                  onChange={(e) => {
                    const startAt = Math.max(0, Math.floor(Number(e.target.value) || 0));
                    setForm((p) => ({
                      ...p,
                      sequence: {
                        ...(p.sequence || emptySequenceConfig()),
                        startAt,
                      },
                    }));
                  }}
                />
              </div>
              <div className="exams-form-group">
                <label htmlFor={`${formId}-seq-pad`}>Digits</label>
                <input
                  id={`${formId}-seq-pad`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={12}
                  value={form.sequence?.padLength ?? 4}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      sequence: {
                        ...(p.sequence || emptySequenceConfig()),
                        padLength: Math.min(12, Math.max(1, Math.floor(Number(e.target.value) || 4))),
                      },
                    }))
                  }
                />
              </div>
              <div className="exams-form-group">
                <label htmlFor={`${formId}-seq-next`}>Next number</label>
                <input
                  id={`${formId}-seq-next`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={form.sequence?.next ?? 1001}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      sequence: {
                        ...(p.sequence || emptySequenceConfig()),
                        next: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      },
                    }))
                  }
                />
              </div>
            </div>

            <div className="exams-sequence-actions">
              <button
                type="button"
                className="exams-btn secondary compact"
                onClick={() =>
                  setForm((p) => {
                    const seq = p.sequence || emptySequenceConfig();
                    return { ...p, sequence: { ...seq, next: seq.startAt } };
                  })
                }
              >
                Reset next to start
              </button>
            </div>
          </div>
        ) : null}

        {/* Auto-fill is a create-form option — not used by Field presets (page mode). */}
        {!isPage &&
        form.dataType !== 'linked' &&
        form.dataType !== 'fromExam' &&
        form.dataType !== 'sequence' ? (
          <SearchableSelect
            id={`${formId}-autofill`}
            label="Auto-fill"
            value={form.autoFill || 'none'}
            options={AUTO_FILL_OPTIONS}
            searchPlaceholder="Search…"
            onChange={(next) =>
              setForm((p) => ({
                ...p,
                autoFill: next,
                required: next !== 'none' ? false : p.required,
              }))
            }
          />
        ) : null}

        {(!form.autoFill || form.autoFill === 'none') &&
          form.dataType !== 'linked' &&
          form.dataType !== 'fromExam' &&
          form.dataType !== 'sequence' && (
            <label className="exams-check-row">
              <input
                type="checkbox"
                checked={form.required}
                onChange={(e) => setForm((p) => ({ ...p, required: e.target.checked }))}
              />
              <span>Required on create form</span>
            </label>
          )}

        {allowUnique && form.dataType === 'sequence' && (
          <label className="exams-check-row">
            <input type="checkbox" checked disabled readOnly />
            <span>Unique (always on for Sequence)</span>
          </label>
        )}

        {allowUnique && form.dataType !== 'sequence' && UNIQUE_FIELD_TYPES.has(form.dataType) && (
          <label className="exams-check-row">
            <input
              type="checkbox"
              checked={Boolean(form.unique)}
              onChange={(e) => setForm((p) => ({ ...p, unique: e.target.checked }))}
            />
            <span>Unique: no two records can have the same value</span>
          </label>
        )}

        {isDateLinkable && (
          <div className="exams-options-block">
            <SearchableSelect
              id={`${formId}-schedule-role`}
              label="Date chips (Exam management)"
              value={form.scheduleRole || ''}
              options={SCHEDULE_ROLE_OPTIONS}
              placeholder="Not used for chips"
              searchThreshold={8}
              onChange={(next) => setForm((p) => ({ ...p, scheduleRole: next }))}
            />
            <p className="exams-config-empty-hint">
              Map this field as Schedule start or Schedule end for Upcoming / Today / Last 7 days. One of each.
            </p>
            <SearchableSelect
              id={`${formId}-same-as`}
              label="Same as date field"
              value={form.sameAsFieldKey || ''}
              options={dateLinkOptions}
              placeholder="None"
              searchPlaceholder="Search date fields…"
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  sameAsFieldKey: next,
                  sameAsDefaultOn: next ? p.sameAsDefaultOn !== false : true,
                }))
              }
            />
            {form.sameAsFieldKey ? (
              <label className="exams-check-row">
                <input
                  type="checkbox"
                  checked={form.sameAsDefaultOn !== false}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, sameAsDefaultOn: e.target.checked }))
                  }
                />
                <span>Default “same as” ON in create form</span>
              </label>
            ) : (
              <p className="exams-config-empty-hint">
                {dateLinkOptions.length > 1
                  ? 'Pick another date field to mirror on the create form.'
                  : 'Add another date field first, then you can link this one to it.'}
              </p>
            )}
          </div>
        )}

        {needsOptions && (
          <div className="exams-options-block">
            {isSmartPick && (
              <p className="exams-config-empty-hint">
                Smart pick: choose a row from another table. Related fields can fill from that same row.
              </p>
            )}

            {(isChoiceField || form.dataType === 'tags') && !isSmartPick && (
              <div className="exams-form-group">
                <span className="exams-audit-label">Options source</span>
                <div className="exams-source-toggle" role="group" aria-label="Options source">
                  <button
                    type="button"
                    className={`exams-source-btn ${(form.optionsSource || 'manual') === 'manual' ? 'active' : ''}`}
                    onClick={() => {
                      setForm((p) => ({ ...p, optionsSource: 'manual' }));
                      if (error) setError('');
                    }}
                  >
                    Manual
                  </button>
                  <button
                    type="button"
                    className={`exams-source-btn ${form.optionsSource === 'config' ? 'active' : ''}`}
                    onClick={() => {
                      setForm((p) => ({ ...p, optionsSource: 'config' }));
                      if (error) setError('');
                    }}
                  >
                    Config list
                  </button>
                  {isChoiceField && (
                    <button
                      type="button"
                      className={`exams-source-btn ${form.optionsSource === 'userTags' ? 'active' : ''}`}
                      onClick={() => {
                        setForm((p) => ({
                          ...p,
                          optionsSource: 'userTags',
                          // Keep current multi flag — Dropdown stays single; Multiselect dropdown stays multi.
                        }));
                        if (error) setError('');
                      }}
                    >
                      User tags
                    </button>
                  )}
                </div>
              </div>
            )}

            {isChoiceField && form.dataType !== 'multiselect' && form.dataType !== 'dropdown' && (
              <label className="exams-check-row">
                <input
                  type="checkbox"
                  checked={Boolean(form.allowMultiple)}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, allowMultiple: e.target.checked }))
                  }
                />
                <span>Allow multiple selection</span>
              </label>
            )}
            {form.dataType === 'dropdown' && (
              <p className="exams-config-empty-hint">
                Dropdown allows one option only. Use Multiselect dropdown to pick several.
                To pick from Vendors / Consignees and auto-fill related fields, use Smart pick.
              </p>
            )}
            {form.dataType === 'multiselect' && form.optionsSource === 'userTags' && (
              <p className="exams-config-empty-hint">
                Multiselect: one center row can be assigned to several people (e.g. 2 VMs + 1 ZM).
                Assigned people see that row; empty means no extra restriction.
              </p>
            )}

            {form.optionsSource === 'userTags' && !isSmartPick ? (
              <TagMultiPicker
                value={form.userTagIds || []}
                onChange={(next) => {
                  setForm((p) => ({ ...p, userTagIds: next }));
                  if (error) setError('');
                }}
              />
            ) : isSmartPick || form.optionsSource === 'table' ? (
              <>
                <SearchableSelect
                  id={`${formId}-lookup-table`}
                  label="Read from table"
                  value={form.lookupTable}
                  options={lookupSources.map((t) => ({ value: t.table, label: t.label }))}
                  placeholder={lookupSources.length ? 'Select a table…' : 'Loading tables…'}
                  searchThreshold={8}
                  onChange={(next) => {
                    setForm((p) => ({ ...p, lookupTable: next, lookupColumn: '', lookupDetail: '' }));
                    if (error) setError('');
                  }}
                />
                {form.lookupTable && (
                  <>
                    <SearchableSelect
                      id={`${formId}-lookup-column`}
                      label="Show this column"
                      value={form.lookupColumn}
                      options={lookupColumns.map((c) => ({ value: c.key, label: c.label }))}
                      placeholder="Select a column…"
                      searchPlaceholder="Search columns…"
                      onChange={(next) => {
                        setForm((p) => ({ ...p, lookupColumn: next }));
                        if (error) setError('');
                      }}
                    />
                    <SearchableSelect
                      id={`${formId}-lookup-detail`}
                      label="Also show (optional)"
                      value={form.lookupDetail}
                      options={[
                        { value: '', label: 'None' },
                        ...lookupColumns.filter((c) => c.key !== form.lookupColumn).map((c) => ({ value: c.key, label: c.label })),
                      ]}
                      placeholder="None"
                      searchPlaceholder="Search columns…"
                      onChange={(next) => setForm((p) => ({ ...p, lookupDetail: next }))}
                    />
                  </>
                )}
                {form.lookupTable && form.lookupColumn && (
                  <div className="exams-fill-columns">
                    <span className="exams-audit-label">Also fill from the same row</span>
                    <p className="exams-config-empty-hint">
                      Each ticked column becomes a read-only field that shows that column of the row picked here.
                    </p>
                    <div className="exams-fill-grid">
                      {lookupColumns
                        .filter((c) => c.key !== form.lookupColumn)
                        .map((c) => (
                          <label key={c.key} className="exams-check-row">
                            <input
                              type="checkbox"
                              checked={(form.fillColumns || []).includes(c.key)}
                              onChange={(e) =>
                                setForm((p) => ({
                                  ...p,
                                  fillColumns: e.target.checked
                                    ? [...(p.fillColumns || []), c.key]
                                    : (p.fillColumns || []).filter((k) => k !== c.key),
                                }))
                              }
                            />
                            <span>{c.label}</span>
                          </label>
                        ))}
                    </div>
                  </div>
                )}
                <p className="exams-config-empty-hint">
                  Read live from that table each time the form opens. The field stores only the row, so a
                  rename there shows up here. Nothing is copied.
                </p>
              </>
            ) : (form.optionsSource || 'manual') === 'manual' ? (
              <div className="exams-form-group">
                <label htmlFor={`${formId}-options`}>Options (one per line)</label>
                <textarea
                  id={`${formId}-options`}
                  value={form.optionsText}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, optionsText: e.target.value }));
                    if (error) setError('');
                  }}
                  placeholder={'Active\nInactive\nPending'}
                  rows={5}
                />
              </div>
            ) : configListOptions.length === 0 ? (
              <p className="exams-config-empty-hint">
                No Config lists yet. Create one in Settings → Config, then come back.
              </p>
            ) : (
              <>
                <SearchableSelect
                  id={`${formId}-config-list`}
                  label="Config dropdown list"
                  value={form.configListId || ''}
                  options={configListOptions}
                  placeholder="Select a list…"
                  searchPlaceholder="Search lists…"
                  onChange={(next) => {
                    setForm((p) => ({ ...p, configListId: next }));
                    if (error) setError('');
                  }}
                />
                {previewConfigOptions.length > 0 && (
                  <div className="exams-config-preview">
                    <span className="exams-audit-label">Live options (follows Config)</span>
                    <div className="exams-options-chips">
                      {previewConfigOptions.map((opt) => (
                        <span key={opt} className="exams-option-chip">
                          {opt}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {(form.optionsSource || 'manual') !== 'table' &&
              form.optionsSource !== 'userTags' &&
              !(form.autoFill && form.autoFill !== 'none') && (
                <SearchableSelect
                  id={`${formId}-default-value`}
                  label="Default value"
                  value={
                    defaultValueChoices.includes(String(form.defaultValue || '').trim())
                      ? String(form.defaultValue || '').trim()
                      : ''
                  }
                  options={[
                    { value: '', label: 'None' },
                    ...defaultValueChoices.map((opt) => ({ value: opt, label: opt })),
                  ]}
                  placeholder="None"
                  searchThreshold={8}
                  onChange={(next) => setForm((p) => ({ ...p, defaultValue: next }))}
                />
              )}
            {(form.optionsSource || 'manual') !== 'table' &&
              form.optionsSource !== 'userTags' &&
              !(form.autoFill && form.autoFill !== 'none') && (
                <p className="exams-config-empty-hint">
                  Prefills the create form. Leave None to start empty.
                </p>
              )}
          </div>
        )}

        {form.dataType === 'linked' && (
          <div className="exams-options-block">
            {linkSourceFields.length === 0 ? (
              <p className="exams-config-empty-hint">
                Add a field that reads from a table (options source “Table column”) first, then link to it here.
              </p>
            ) : (
              <>
                <SearchableSelect
                  id={`${formId}-linked-field`}
                  label="Read from field"
                  value={form.linkedFieldKey}
                  options={linkSourceFields.map((f) => ({ value: f.key, label: f.label }))}
                  placeholder="Select a field…"
                  searchThreshold={8}
                  onChange={(next) => {
                    setForm((p) => ({ ...p, linkedFieldKey: next, linkedColumn: '' }));
                    if (error) setError('');
                  }}
                />
                {linkSource && (
                  <SearchableSelect
                    id={`${formId}-linked-column`}
                    label="Show this column"
                    value={form.linkedColumn}
                    options={linkColumns.map((c) => ({ value: c.key, label: c.label }))}
                    placeholder={linkColumns.length ? 'Select a column…' : 'Loading columns…'}
                    searchPlaceholder="Search columns…"
                    onChange={(next) => {
                      setForm((p) => ({ ...p, linkedColumn: next }));
                      if (error) setError('');
                    }}
                  />
                )}
                <p className="exams-config-empty-hint">
                  Read-only. Shows that column of the row picked in the field above, and follows it live.
                </p>
              </>
            )}
          </div>
        )}

        {form.dataType === 'fromExam' && (
          <div className="exams-options-block">
            {examFieldOptions.length === 0 ? (
              <p className="exams-config-empty-hint">
                “From exam” mirrors a value from Exam management onto every center row. Open this builder from a
                center list after exam fields exist.
              </p>
            ) : (
              <>
                <SearchableSelect
                  id={`${formId}-exam-field`}
                  label="Exam field to show"
                  value={form.examFieldKey}
                  options={examFieldOptions}
                  placeholder="Select an exam field…"
                  searchThreshold={8}
                  onChange={(next) => {
                    setForm((p) => ({ ...p, examFieldKey: next }));
                    if (error) setError('');
                  }}
                />
                <p className="exams-config-empty-hint">
                  Read-only. Every center row shows that exam’s current value (not stored on the center).
                </p>
              </>
            )}
          </div>
        )}

        {needsFormula && (
          <div className="exams-form-group">
            <label htmlFor={`${formId}-formula`}>Formula</label>
            <input
              id={`${formId}-formula`}
              type="text"
              value={form.formula}
              onChange={(e) => {
                setForm((p) => ({ ...p, formula: e.target.value }));
                if (error) setError('');
              }}
              placeholder="e.g. {shifts} * {centres}"
            />
          </div>
        )}
      </div>

      <div className={isPage ? 'exams-drawer-footer exams-drawer-footer-compact efb-inline-editor-foot' : footerClass}>
        <button type="button" className="exams-btn secondary compact" onClick={closeEditor}>
          Cancel
        </button>
        <button type="submit" className="exams-btn primary compact">
          <Plus size={14} />
          <span>{isEditing ? 'Save' : 'Create'}</span>
        </button>
      </div>
    </form>
  );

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
                {rail}
                <div className={isPage ? 'efb-detail' : 'efb-flow'}>
                {(!isPage || showDetails) && topSlot}
                {isPage && editorOpen && !isEditing && !showDetails && (
                  <div className="efb-inline-editor efb-inline-editor--new">
                    <div className="efb-inline-editor-head">
                      <Plus size={13} aria-hidden="true" />
                      <span>New <strong>{typeLabel(form.dataType)}</strong> field</span>
                    </div>
                    {fieldEditor}
                  </div>
                )}
                {!showDetails && fields.length > 0 && (
                  <div className="exams-fields-panel">
                    <div className="exams-field-section-bar">
                      <span className="efb-group-title">
                        {activeItem && activeItem.id !== FIELD_GROUP_ALL ? activeItem.label : 'Fields'} ·{' '}
                        {isFiltered ? `${visibleFields.length} of ${fields.length}` : fields.length}
                      </span>
                      {isPage && searchBox}
                      <span className="exams-field-section-actions">
                        {onLoadPreset ? (
                          <button
                            type="button"
                            className="exams-text-add-btn"
                            onClick={onLoadPreset}
                            disabled={loadPresetBusy}
                            title="Replace these fields with the saved preset"
                          >
                            <Download size={13} />
                            {loadPresetBusy ? 'Loading…' : 'Load preset'}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="exams-text-add-btn"
                          onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
                          aria-pressed={selectMode}
                        >
                          <SquareCheck size={13} />
                          {selectMode ? 'Cancel' : 'Select'}
                        </button>
                        <button
                          type="button"
                          className="exams-text-add-btn"
                          onClick={openBulk}
                          title={
                            activeImportPresetId
                              ? `Import more fields from ${activeItem?.label || 'this preset'}`
                              : 'Bulk add fields'
                          }
                        >
                          <ListPlus size={13} />
                          {activeImportPresetId ? 'Import more' : 'Bulk add'}
                        </button>
                        <button type="button" className="exams-text-add-btn" onClick={() => setGroupsOpen(true)}>
                          <Link2 size={13} />
                          Groups
                        </button>
                        <button
                          type="button"
                          className="exams-text-add-btn"
                          onClick={openAddMenu}
                          aria-expanded={activeImportPresetId ? undefined : typesOpen}
                          title={
                            activeImportPresetId
                              ? `Import fields from ${activeItem?.label || 'this preset'}`
                              : undefined
                          }
                        >
                          <Plus size={13} />
                          {activeImportPresetId ? 'Add from preset' : typesOpen ? 'Close' : 'Add'}
                        </button>
                      </span>
                    </div>

                    {activeItem?.hint && activeItem.id !== FIELD_GROUP_ALL && (
                      <p className="efb-group-hint">{activeItem.hint}</p>
                    )}

                    {!isPage && searchBox}

                    {selectMode && (
                      <div className="exams-field-select-bar" role="toolbar" aria-label="Bulk field actions">
                        <label className="exams-field-select-all">
                          <input
                            type="checkbox"
                            checked={visibleFields.length > 0 && visibleFields.every((f) => selectedIds.has(f.id))}
                            onChange={(e) =>
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                visibleFields.forEach((f) => (e.target.checked ? next.add(f.id) : next.delete(f.id)));
                                return next;
                              })
                            }
                          />
                          <span>{selectedIds.size > 0 ? `${selectedIds.size} selected` : 'Select all'}</span>
                        </label>
                        <button
                          type="button"
                          className="exams-field-select-delete"
                          disabled={selectedIds.size === 0}
                          onClick={handleDeleteSelected}
                        >
                          <Trash2 size={13} />
                          Delete{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
                        </button>
                      </div>
                    )}

                    {visibleFields.length === 0 ? (
                      <div className="exams-field-list-empty">
                        <p>
                          {searchQuery
                            ? `No fields match “${fieldSearch.trim()}”.`
                            : activeImportPresetId
                              ? `No fields imported from ${activeItem?.label || 'this preset'} yet.`
                              : 'No fields in this group.'}
                        </p>
                        {activeImportPresetId && !searchQuery ? (
                          <button
                            type="button"
                            className="exams-text-add-btn"
                            onClick={() => openImportFromPreset(activeImportPresetId)}
                          >
                            <Plus size={13} />
                            Import from {activeItem?.label || 'preset'}
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <ul className="exams-field-list">
                        {visibleFields.map((field) => {
                          const Icon = TYPE_ICONS[field.dataType] || Type;
                          const isDragging = dragFieldId === field.id;
                          const isDragOver = dragOverFieldId === field.id && dragFieldId !== field.id;
                          const canReorder = !isFiltered;
                          const users = field.key ? usedBy.get(field.key) || [] : [];
                          const isEditingRow = isPage && editorOpen && isEditing && form.id === field.id;
                          return (
                            <React.Fragment key={field.id}>
                            <li
                              className={`exams-field-row${isEditingRow ? ' is-editing' : ''}${selectMode && selectedIds.has(field.id) ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
                              onDragOver={
                                canReorder
                                  ? (e) => {
                                    e.preventDefault();
                                    e.dataTransfer.dropEffect = 'move';
                                    if (dragOverFieldId !== field.id) setDragOverFieldId(field.id);
                                  }
                                  : undefined
                              }
                              onDragLeave={
                                canReorder
                                  ? () => {
                                    if (dragOverFieldId === field.id) setDragOverFieldId(null);
                                  }
                                  : undefined
                              }
                              onDrop={
                                canReorder
                                  ? (e) => {
                                    e.preventDefault();
                                    const fromId = e.dataTransfer.getData('text/plain') || dragFieldId;
                                    reorderFields(fromId, field.id);
                                    setDragFieldId(null);
                                    setDragOverFieldId(null);
                                  }
                                  : undefined
                              }
                            >
                              {selectMode && (
                                <input
                                  type="checkbox"
                                  className="exams-field-row-check"
                                  checked={selectedIds.has(field.id)}
                                  onChange={() => toggleSelected(field.id)}
                                  aria-label={`Select ${field.label}`}
                                />
                              )}
                              <button
                                type="button"
                                className="exams-field-drag-handle"
                                draggable={canReorder}
                                disabled={!canReorder}
                                title={canReorder ? 'Drag to reorder' : 'Show all fields and clear search to reorder'}
                                aria-label={`Drag to reorder ${field.label}`}
                                onDragStart={
                                  canReorder
                                    ? (e) => {
                                      e.dataTransfer.effectAllowed = 'move';
                                      e.dataTransfer.setData('text/plain', field.id);
                                      setDragFieldId(field.id);
                                    }
                                    : undefined
                                }
                                onDragEnd={() => {
                                  setDragFieldId(null);
                                  setDragOverFieldId(null);
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <GripVertical size={16} strokeWidth={2} aria-hidden="true" />
                              </button>

                              <button
                                type="button"
                                className="exams-field-row-main"
                                onClick={() => (selectMode ? toggleSelected(field.id) : openEdit(field))}
                                title={`Edit ${field.label}`}
                              >
                                <span className="exams-field-icon-wrap" aria-hidden="true">
                                  <Icon size={14} strokeWidth={2} />
                                </span>
                                <span className="exams-field-text">
                                  <span className="exams-field-row-label">
                                    {field.label}
                                    {(isSharedImportedField(field) ||
                                      isCombinedField(field) ||
                                      field.sharedFromLabel) && (() => {
                                      const src = importedSourceLabel(field, {
                                        presets: presetSources,
                                        preferredService: currentServiceValue,
                                      });
                                      const abbr = sourceNameInitials(src);
                                      return (
                                        <span
                                          className="exams-field-imported-badge"
                                          title={src ? `Imported · from ${src}` : 'Imported'}
                                          aria-label={src ? `Imported · from ${src}` : 'Imported'}
                                        >
                                          <Link2 size={12} strokeWidth={2.25} aria-hidden="true" />
                                          {(isPage ? src : abbr) ? (
                                            <span className="exams-field-imported-abbr" aria-hidden="true">
                                              {isPage ? src : abbr}
                                            </span>
                                          ) : null}
                                        </span>
                                      );
                                    })()}
                                  </span>
                                  <span className="exams-field-row-meta">{fieldMeta(field)}</span>
                                  {users.length > 0 && (
                                    <span
                                      className="efb-used-by"
                                      title={users.map((u) => `${u.label} (${u.how})`).join('\n')}
                                    >
                                      <span className="efb-used-by-label">Used by</span>
                                      {users.slice(0, 4).map((u) => (
                                        <span key={`${u.key}-${u.how}`} className="efb-used-by-chip">
                                          {u.label}
                                          <em>{u.how}</em>
                                        </span>
                                      ))}
                                      {users.length > 4 && (
                                        <span className="efb-used-by-chip is-more">+{users.length - 4}</span>
                                      )}
                                    </span>
                                  )}
                                </span>
                              </button>

                              <div className="exams-field-row-actions" hidden={selectMode}>
                                <button
                                  type="button"
                                  className="exams-icon-btn"
                                  onClick={() => openEdit(field)}
                                  aria-label={`Edit ${field.label}`}
                                  title="Edit"
                                >
                                  <Pencil size={13} />
                                </button>
                                <button
                                  type="button"
                                  className="exams-icon-btn danger"
                                  onClick={() => handleDelete(field.id)}
                                  aria-label={`Delete ${field.label}`}
                                  title="Delete"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </li>
                            {isEditingRow && (
                              <li className="efb-inline-editor" aria-label={`Edit ${field.label}`}>
                                <div className="efb-inline-editor-head">
                                  <Pencil size={13} aria-hidden="true" />
                                  <span>Editing <strong>{field.label}</strong></span>
                                </div>
                                {fieldEditor}
                              </li>
                            )}
                            </React.Fragment>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}

                {!showDetails && !activeImportPresetId && (fields.length === 0 || typesOpen) && (
                  <div className={`exams-type-picker ${fields.length > 0 ? 'with-fields' : ''}`}>
                    <div className="exams-field-section-bar">
                      <span>{fields.length === 0 ? 'Choose a field type' : 'Add field type'}</span>
                      {fields.length === 0 && (
                        <span className="exams-field-section-actions">
                          {onLoadPreset ? (
                            <button
                              type="button"
                              className="exams-text-add-btn"
                              onClick={onLoadPreset}
                              disabled={loadPresetBusy}
                              title="Load fields from the saved preset"
                            >
                              <Download size={13} />
                              {loadPresetBusy ? 'Loading…' : 'Load preset'}
                            </button>
                          ) : null}
                          <button type="button" className="exams-text-add-btn" onClick={openBulk}>
                            <ListPlus size={13} />
                            Bulk add
                          </button>
                        </span>
                      )}
                    </div>
                    <div className="exams-type-grid">
                      {EXAM_FIELD_TYPES.filter((t) => {
                        if (t.value === 'fromExam' && !enableFromExam) return false;
                        // Combined and summary columns are created from Bulk add.
                        if (t.value === 'combined' || t.value === 'summary') return false;
                        // Lookup is Center-CSR Bulk Fields (business-key join).
                        if (t.value === 'lookup') return false;
                        return true;
                      }).map((t) => {
                        const Icon = TYPE_ICONS[t.value] || Type;
                        return (
                          <button
                            key={t.value}
                            type="button"
                            className="exams-type-tile"
                            onClick={() => openCreate(t.value)}
                            title={`Add ${t.label} field`}
                          >
                            <Icon size={14} strokeWidth={2} />
                            <span>{t.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                </div>
              </div>
              {footer && <div className={footerClass}>{footer}</div>}
            </>
          ) : (
            fieldEditor
          )}
        </Shell>
      </div>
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
    </>
  );
};
