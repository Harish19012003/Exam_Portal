/**
 * ExamFieldListPanel
 *
 * The detail / flow pane extracted from ExamFieldBuilder:
 *   – topSlot (page-mode details pane)
 *   – exams-fields-panel  (draggable field list with select/delete)
 *   – exams-type-picker   (field type grid for creating new fields)
 *
 * All state and handlers live in ExamFieldBuilder; this component is a
 * pure render layer.
 */
import React, { Fragment } from 'react';
import {
  X,
  Search,
  GripVertical,
  Pencil,
  Trash2,
  Plus,
  SquareCheck,
  ListPlus,
  Link2,
  Download,
  // TYPE_ICONS icons
  Type,
  Code2,
  Mail,
  Phone,
  PhoneCall,
  Hash,
  Calendar,
  Clock,
  List,
  BadgeCheck,
  Tags,
  ToggleLeft,
  Circle,
  Percent,
  Star,
  Image,
  Paperclip,
  Sigma,
  Layers,
  Rows3,
  Copy,
  Database,
} from 'lucide-react';
import { EXAM_FIELD_TYPES } from './examFieldTypes';
import { FIELD_GROUP_ALL } from './fieldGroups';
import { isCombinedField } from './examCombinedFields';
import {
  isSharedImportedField,
  importedSourceLabel,
  sourceNameInitials,
} from '@exam-view/shared';

// ── type icon map (mirrors the original in ExamFieldBuilder) ─────────────────
const TYPE_ICONS = {
  text: Type,
  code: Code2,
  mono: Code2,
  email: Mail,
  phone: Phone,
  number: Hash,
  aadhaar: Hash,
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

/**
 * @param {{
 *   isPage: boolean,
 *   showDetails: boolean,
 *   topSlot: React.ReactNode,
 *   fields: array,
 *   visibleFields: array,
 *   isFiltered: boolean,
 *   fieldSearch: string,
 *   setFieldSearch: function,
 *   searchQuery: string,
 *   dragFieldId: string|null,
 *   setDragFieldId: function,
 *   dragOverFieldId: string|null,
 *   setDragOverFieldId: function,
 *   reorderFields: function,
 *   selectMode: boolean,
 *   setSelectMode: function,
 *   selectedIds: Set,
 *   setSelectedIds: function,
 *   toggleSelected: function,
 *   setSelectMode: function,
 *   exitSelectMode: function,
 *   handleDeleteSelected: function,
 *   handleDelete: function,
 *   activeItem: object|null,
 *   activeImportPresetId: string,
 *   typesOpen: boolean,
 *   enableFromExam: boolean,
 *   openCreate: function,
 *   openEdit: function,
 *   openBulk: function,
 *   openAddMenu: function,
 *   setGroupsOpen: function,
 *   openImportFromPreset: function,
 *   onLoadPreset: function|null,
 *   loadPresetBusy: boolean,
 *   fieldMeta: function,
 *   presetSources: array|null,
 *   currentServiceValue: string,
 *   usedBy: Map,
 * }} props
 */
export const ExamFieldListPanel = ({
  isPage,
  showDetails,
  topSlot,
  fields,
  visibleFields,
  isFiltered,
  fieldSearch,
  setFieldSearch,
  searchQuery,
  dragFieldId,
  setDragFieldId,
  dragOverFieldId,
  setDragOverFieldId,
  reorderFields,
  selectMode,
  setSelectMode,
  selectedIds,
  setSelectedIds,
  toggleSelected,
  exitSelectMode,
  handleDeleteSelected,
  handleDelete,
  activeItem,
  activeImportPresetId,
  typesOpen,
  enableFromExam,
  openCreate,
  openEdit,
  openBulk,
  showCallingStatusCounts = false,
  openCallingStatusCounts,
  openAddMenu,
  setGroupsOpen,
  openImportFromPreset,
  onLoadPreset,
  loadPresetBusy,
  fieldMeta,
  presetSources,
  currentServiceValue,
  usedBy,
}) => {
  // ── search box (shared between page and drawer layouts) ──────────────────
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

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <div className={isPage ? 'efb-detail' : 'efb-flow'}>
      {(!isPage || showDetails) && topSlot}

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
              {showCallingStatusCounts ? (
                <button
                  type="button"
                  className="exams-text-add-btn"
                  onClick={() => openCallingStatusCounts?.()}
                  title="Count Op/Guard Calling rows into Going / Reject / Pending columns"
                >
                  <PhoneCall size={13} />
                  Calling counts
                </button>
              ) : null}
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
                  ? `No fields match "${fieldSearch.trim()}".`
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
                return (
                  <Fragment key={field.id}>
                    <li
                      className={`exams-field-row${selectMode && selectedIds.has(field.id) ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}${isDragOver ? ' is-drag-over' : ''}`}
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
                                    {abbr ? (
                                      <span className="exams-field-imported-abbr" aria-hidden="true">
                                        {abbr}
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
                  </Fragment>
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
  );
};
