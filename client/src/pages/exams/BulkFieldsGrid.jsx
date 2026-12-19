import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  GripVertical,
  Info,
  Link2,
  Trash2,
} from 'lucide-react';
import { importedSourceLabel, sourceNameInitials } from '@exam-view/shared';
import { buildLookupMatchFromUi, lookupChipText, lookupSourceViewLabel } from './centerCsrLookupUi';
import {
  CHOICE_FIELD_TYPES,
  DATE_LINK_TYPES,
  OPTIONS_FIELD_TYPES,
  PHONE_VALIDATION_PRESETS,
  UNIQUE_FIELD_TYPES,
  normalizeFieldKey,
} from './examFieldTypes';
import { SearchableSelect } from './SearchableSelect';
import { getConfigListById } from '../settings/configStorage';
import { SCHEDULE_ROLE_OPTIONS } from './examDateWindow';
import { TagPickCellButton } from './TagMultiPicker';
import { summaryChipText } from './examSummaryFields';
import { OPTIONS_SOURCES, effectiveSource, TYPE_WORDS } from './bulkFieldsFormModel';

/**
 * Editable fields table for BulkFieldsModal — renders when tab === 'fields'.
 * Also renders the type-hint tooltip that floats near the Type column header.
 * Pure presentational; all state and handlers come from BulkFieldsModal as props.
 */
export function BulkFieldsGrid({
  // DOM refs
  bodyRef,
  tableRef,
  // Row data
  visibleFieldRows,
  rows,
  validation,
  changedIds,
  existingCount,
  // Flags
  allowUnique,
  enableApiHeader,
  fieldSearchQ,
  fieldSearch,
  // Column pinning — functions so BulkFieldsModal owns the pinCount/pinLefts state
  pinned,
  pinButton,
  // Field drag state
  dragRid,
  setDragRid,
  dragOverRid,
  setDragOverRid,
  isFieldDraggingRef,
  noteFieldDragPointer,
  stopFieldDragAutoScroll,
  // Row mutation handlers
  update,
  setLabel,
  handlePaste,
  handleKeyDown,
  addRow,
  moveRow,
  duplicateRow,
  removeRow,
  nudgeRow,
  cellError,
  // Nested modal openers
  openSummaryModal,
  openLookupModal,
  openCombinedModal,
  openImportModal,
  // Data for cells
  lookupSources,
  assignableTags,
  configListChoices,
  examFieldOptions,
  viewBulkTypes,
  uniqueRoleByKey,
  // Import-badge helpers
  canImportShared,
  sourceLabelOpts,
  // Placeholders
  labelPlaceholder,
  keyPlaceholder,
  // Type tooltip
  tip,
  setTip,
  showTip,
  hideTip,
  tipTimer,
}) {
  // Helpers scoped to the grid (derived from props, no new state)
  const columnsOf = (tableKey) =>
    lookupSources.find((t) => t.table === tableKey)?.columns || [];
  const columnLabel = (tableKey, column) =>
    columnsOf(tableKey).find((c) => c.key === column)?.label || column;

  return (
    <>
      {/* ---- Main scrollable table ---- */}
      <div
        className="exams-bulk-body"
        ref={bodyRef}
        onScroll={() => tip && setTip(null)}
        onDragOver={(e) => {
          if (!isFieldDraggingRef.current) return;
          e.preventDefault();
          noteFieldDragPointer(e.clientY);
        }}
      >
        <table
          ref={tableRef}
          className="exams-bulk-table"
          style={{
            width: `max(100%, ${1860 + (allowUnique ? 90 : 0) + (enableApiHeader ? 180 : 0)}px)`,
          }}
        >
          <colgroup>
            <col style={{ width: 124 }} />
            <col style={{ width: 240 }} />
            <col style={{ width: 180 }} />
            {enableApiHeader ? <col style={{ width: 180 }} /> : null}
            <col style={{ width: 160 }} />
            <col style={{ width: 220 }} />
            <col style={{ width: 140 }} />
            <col style={{ width: 150 }} />
            <col style={{ width: 180 }} />
            <col style={{ width: 280 }} />
            <col style={{ width: 90 }} />
            {allowUnique && <col style={{ width: 90 }} />}
            <col style={{ width: 96 }} />
          </colgroup>
          <thead>
            <tr>
              <th {...pinned(0, 'col-num')}>
                <span className="exams-bulk-th-info">
                  #
                  {pinButton(0, '#')}
                </span>
              </th>
              <th {...pinned(1)}>
                <span className="exams-bulk-th-info">
                  Label
                  {pinButton(1, 'Label')}
                </span>
              </th>
              <th {...pinned(2)}>
                <span className="exams-bulk-th-info">
                  Key
                  {pinButton(2, 'Key')}
                </span>
              </th>
              {enableApiHeader ? (
                <th {...pinned(3)}>
                  <span className="exams-bulk-th-info">
                    API header
                    {pinButton(3, 'API header')}
                  </span>
                </th>
              ) : null}
              <th {...pinned(enableApiHeader ? 4 : 3)}>
                <span className="exams-bulk-th-info">
                  Type
                  <button
                    type="button"
                    className={`exams-bulk-info-btn${tip ? ' is-open' : ''}`}
                    onMouseEnter={(e) => showTip(e.currentTarget)}
                    onMouseLeave={() => hideTip()}
                    onFocus={(e) => showTip(e.currentTarget)}
                    onBlur={() => hideTip()}
                    onClick={(e) =>
                      tip?.pinned ? hideTip(true) : showTip(e.currentTarget, true)
                    }
                    aria-label="How pasted types are matched"
                    aria-describedby={tip ? 'exams-bulk-type-tip' : undefined}
                  >
                    <Info size={14} />
                  </button>
                  {pinButton(enableApiHeader ? 4 : 3, 'Type')}
                </span>
              </th>
              <th>Validation</th>
              <th>Options from</th>
              <th>Table</th>
              <th>Column</th>
              <th>Options</th>
              <th className="col-req">Required</th>
              {allowUnique && (
                <th
                  className="col-req"
                  title="No two records can share a value in this field"
                >
                  Unique
                </th>
              )}
              <th className="col-act" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {visibleFieldRows.length === 0 ? (
              <tr className="exams-bulk-empty-search">
                <td colSpan={13 + (allowUnique ? 1 : 0) + (enableApiHeader ? 1 : 0)}>
                  {fieldSearchQ
                    ? `No fields match "${String(fieldSearch || '').trim()}".`
                    : 'No fields yet.'}
                </td>
              </tr>
            ) : null}
            {visibleFieldRows.map(({ row, i }) => {
              const needsOptions = OPTIONS_FIELD_TYPES.has(row.dataType);
              const isPhone = row.dataType === 'phone';
              const isLast = i === rows.length - 1;
              return (
                <tr
                  key={row.rid}
                  data-rid={row.rid}
                  className={`${Object.keys(validation[i].errors).length ? 'has-error' : ''}${dragRid === row.rid ? ' is-dragging' : ''}${dragOverRid === row.rid && dragRid !== row.rid ? ' is-drag-over' : ''}`.trim()}
                  onDragOver={(e) => {
                    if (!dragRid) return;
                    e.preventDefault();
                    noteFieldDragPointer(e.clientY);
                    if (dragOverRid !== row.rid) setDragOverRid(row.rid);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    moveRow(dragRid, row.rid);
                    isFieldDraggingRef.current = false;
                    stopFieldDragAutoScroll();
                    setDragRid(null);
                    setDragOverRid(null);
                  }}
                >
                  {/* ---- # / grip / badges ---- */}
                  <td {...pinned(0, 'col-num')} data-label="#">
                    <button
                      type="button"
                      className="exams-bulk-grip"
                      draggable
                      data-grip={row.rid}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', row.rid);
                        isFieldDraggingRef.current = true;
                        noteFieldDragPointer(e.clientY);
                        setDragRid(row.rid);
                      }}
                      onDragEnd={() => {
                        isFieldDraggingRef.current = false;
                        stopFieldDragAutoScroll();
                        setDragRid(null);
                        setDragOverRid(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                          e.preventDefault();
                          nudgeRow(row.rid, e.key === 'ArrowUp' ? -1 : 1);
                        }
                      }}
                      aria-label={`Move row ${i + 1}. Drag, or press Alt and an arrow key`}
                      title="Drag to reorder (Alt + ↑ / ↓)"
                    >
                      <GripVertical size={14} />
                    </button>
                    <span className="exams-bulk-rownum">
                      {validation[i].blank ? (
                        i + 1
                      ) : rows[i].existingId &&
                        !changedIds.has(row.rid) &&
                        !Object.keys(validation[i].errors).length ? (
                        i + 1
                      ) : Object.keys(validation[i].errors).length ? (
                        <AlertCircle size={15} className="is-bad" aria-label="Row has errors" />
                      ) : (
                        <CheckCircle2 size={15} className="is-ok" aria-label="Row is valid" />
                      )}
                      {row.dataType === 'lookup' && row.lookupFromView ? (
                        <span
                          className="exams-bulk-imported-badge"
                          title={`Lookup · ${lookupChipText({
                            view: row.lookupFromView,
                            column: row.lookupFromColumn,
                            match: row.lookupFromMatch,
                          })}`}
                          aria-label={`Lookup from ${lookupSourceViewLabel(row.lookupFromView)}`}
                        >
                          <Link2 size={11} strokeWidth={2.25} aria-hidden="true" />
                          {sourceNameInitials(lookupSourceViewLabel(row.lookupFromView)) ? (
                            <span className="exams-bulk-imported-abbr" aria-hidden="true">
                              {sourceNameInitials(lookupSourceViewLabel(row.lookupFromView))}
                            </span>
                          ) : (
                            <span className="exams-bulk-imported-abbr" aria-hidden="true">
                              LK
                            </span>
                          )}
                        </span>
                      ) : null}
                      {row.sharedFromView || row.sharedFromLabel ? (
                        <button
                          type="button"
                          className="exams-bulk-imported-badge"
                          title={`Imported · from ${importedSourceLabel(row, sourceLabelOpts)}.${row.sharedFromView ? ' Click to edit unique import.' : ''}`}
                          aria-label={`Imported · from ${importedSourceLabel(row, sourceLabelOpts)}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (canImportShared && row.sharedFromView) openImportModal(true);
                          }}
                        >
                          <Link2 size={11} strokeWidth={2.25} aria-hidden="true" />
                          {sourceNameInitials(importedSourceLabel(row, sourceLabelOpts)) ? (
                            <span className="exams-bulk-imported-abbr" aria-hidden="true">
                              {sourceNameInitials(importedSourceLabel(row, sourceLabelOpts))}
                            </span>
                          ) : null}
                        </button>
                      ) : null}
                    </span>
                  </td>

                  {/* ---- Label ---- */}
                  <td {...pinned(1)} data-label="Label">
                    <div className="exams-bulk-label-cell">
                      <input
                        type="text"
                        data-col="label"
                        value={row.label}
                        placeholder={labelPlaceholder}
                        className={cellError(i, 'label') ? 'invalid' : ''}
                        onChange={(e) => setLabel(row.rid, e.target.value)}
                        onPaste={(e) => handlePaste(e, row.rid, 'label')}
                        onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                        autoFocus={i === existingCount}
                        aria-label={`Row ${i + 1} label`}
                      />
                      {uniqueRoleByKey.get(String(row.key || '').trim())?.length ? (
                        <span className="exams-bulk-unique-roles">
                          {uniqueRoleByKey.get(String(row.key || '').trim()).map((role) => (
                            <button
                              key={role}
                              type="button"
                              className={`exams-bulk-unique-role is-${role.startsWith('unique') ? 'unique' : role.replace(/\s+/g, '-')}`}
                              title={
                                role.startsWith('unique')
                                  ? `Part of Unique import key (${role}). Click to edit.`
                                  : role === 'count'
                                    ? 'Count result field for Unique import. Click to edit.'
                                    : role === 'sum'
                                      ? 'Sum result field for Unique import. Click to edit.'
                                      : 'Sum source field for Unique import. Click to edit.'
                              }
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (canImportShared) openImportModal(true);
                              }}
                            >
                              {role}
                            </button>
                          ))}
                        </span>
                      ) : null}
                    </div>
                    {cellError(i, 'label') && (
                      <span className="exams-bulk-err">{cellError(i, 'label')}</span>
                    )}
                  </td>

                  {/* ---- Key ---- */}
                  <td {...pinned(2)} data-label="Key">
                    <input
                      type="text"
                      data-col="key"
                      onPaste={(e) => handlePaste(e, row.rid, 'key')}
                      value={row.key}
                      disabled={Boolean(row.existingId)}
                      title={
                        row.existingId
                          ? 'A key cannot change after the field is created'
                          : undefined
                      }
                      placeholder={keyPlaceholder}
                      className={cellError(i, 'key') ? 'invalid' : ''}
                      onChange={(e) =>
                        update(row.rid, {
                          key: normalizeFieldKey(e.target.value),
                          keyTouched: true,
                        })
                      }
                      onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                      aria-label={`Row ${i + 1} key`}
                    />
                    {cellError(i, 'key') && (
                      <span className="exams-bulk-err">{cellError(i, 'key')}</span>
                    )}
                  </td>

                  {/* ---- API header (optional) ---- */}
                  {enableApiHeader ? (
                    <td {...pinned(3)} data-label="API header">
                      <input
                        type="text"
                        data-col="apiHeader"
                        value={row.apiHeader || ''}
                        placeholder={row.label?.trim() || 'e.g. Centre Code'}
                        title="TrustView / API response column name. Keep this when you rename Label."
                        spellCheck={false}
                        onChange={(e) => update(row.rid, { apiHeader: e.target.value })}
                        onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                        aria-label={`Row ${i + 1} API header`}
                      />
                    </td>
                  ) : null}

                  {/* ---- Type ---- */}
                  <td {...pinned(enableApiHeader ? 4 : 3)} data-label="Type">
                    {row.dataType === 'linked' ? (
                      <span className="exams-bulk-static-chip">Linked value</span>
                    ) : row.dataType === 'combined' && openCombinedModal ? (
                      <button
                        type="button"
                        className="exams-bulk-static-chip"
                        onClick={() => openCombinedModal(row.rid)}
                        title="Edit combined column"
                      >
                        Combined
                      </button>
                    ) : row.dataType === 'combined' ? (
                      <span
                        className="exams-bulk-static-chip"
                        title={(row.combineKeys || []).join(row.combineSeparator || ', ')}
                      >
                        Combined
                      </span>
                    ) : row.dataType === 'summary' ? (
                      <button
                        type="button"
                        className="exams-bulk-static-chip"
                        onClick={() => openSummaryModal(row.rid)}
                        title="Edit summary column"
                      >
                        Summary
                      </button>
                    ) : (
                      <SearchableSelect
                        className="exams-bulk-select"
                        portal
                        value={row.dataType}
                        options={viewBulkTypes}
                        searchPlaceholder="Search field types…"
                        ariaLabel={`Row ${i + 1} type`}
                        onChange={(next) => {
                          update(row.rid, {
                            dataType: next,
                            ...(CHOICE_FIELD_TYPES.has(next) ? {} : { optionsSource: 'manual' }),
                            ...(DATE_LINK_TYPES.has(next) ? {} : { scheduleRole: '' }),
                            ...(next !== 'phone'
                              ? {
                                  phoneValidationMode: 'none',
                                  phonePattern: '',
                                  phoneMessage: '',
                                }
                              : {}),
                            ...(next === 'aadhaar'
                              ? { aadhaarEnabled: true }
                              : {
                                  aadhaarEnabled: false,
                                  aadhaarStatusFieldKey: '',
                                }),
                            ...(next !== 'formula' ? { formula: '' } : {}),
                            ...(next !== 'lookup'
                              ? {
                                  lookupFromView: '',
                                  lookupFromColumn: '',
                                  lookupFromMatch: null,
                                }
                              : {
                                  lookupFromMatch: buildLookupMatchFromUi({
                                    localKey: 'center_code',
                                    sourceKey: 'center_code',
                                  }),
                                }),
                          });
                          if (next === 'lookup') openLookupModal(row.rid);
                        }}
                      />
                    )}
                  </td>

                  {/* ---- Validation ---- */}
                  <td data-label="Validation" className="exams-bulk-validation-cell">
                    {isPhone ? (
                      <div className="exams-bulk-phone-validation">
                        <SearchableSelect
                          className="exams-bulk-select"
                          portal
                          value={row.phoneValidationMode || 'none'}
                          options={PHONE_VALIDATION_PRESETS}
                          searchThreshold={8}
                          ariaLabel={`Row ${i + 1} phone validation`}
                          onChange={(next) =>
                            update(row.rid, {
                              phoneValidationMode: next,
                              phonePattern: next === 'custom' ? row.phonePattern : '',
                            })
                          }
                        />
                        {row.phoneValidationMode === 'custom' && (
                          <>
                            <input
                              type="text"
                              data-col="phonePattern"
                              value={row.phonePattern}
                              placeholder="Regex e.g. ^[6-9]\\d{9}$"
                              className={cellError(i, 'phonePattern') ? 'invalid' : ''}
                              onChange={(e) =>
                                update(row.rid, { phonePattern: e.target.value })
                              }
                              onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                              aria-label={`Row ${i + 1} custom regex`}
                              spellCheck={false}
                            />
                            {cellError(i, 'phonePattern') && (
                              <span className="exams-bulk-err">
                                {cellError(i, 'phonePattern')}
                              </span>
                            )}
                            <input
                              type="text"
                              data-col="phoneMessage"
                              value={row.phoneMessage}
                              placeholder="Error message (optional)"
                              onChange={(e) =>
                                update(row.rid, { phoneMessage: e.target.value })
                              }
                              onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                              aria-label={`Row ${i + 1} validation message`}
                            />
                          </>
                        )}
                      </div>
                    ) : row.dataType === 'aadhaar' ? (
                      <SearchableSelect
                        className="exams-bulk-select"
                        portal
                        value={row.aadhaarStatusFieldKey || ''}
                        options={(rows || [])
                          .filter((other) => other.rid !== row.rid && String(other.key || '').trim())
                          .map((other) => ({
                            value: other.key,
                            label: `${other.label || other.key} (${other.key})`,
                          }))}
                        placeholder="Valid / Not Valid column"
                        searchThreshold={6}
                        ariaLabel={`Row ${i + 1} Aadhaar status column`}
                        onChange={(next) =>
                          update(row.rid, { aadhaarEnabled: true, aadhaarStatusFieldKey: next })
                        }
                      />
                    ) : (
                      <input
                        type="text"
                        disabled
                        placeholder="—"
                        aria-hidden="true"
                        tabIndex={-1}
                      />
                    )}
                  </td>

                  {/* ---- Options from ---- */}
                  <td data-label="Options from">
                    {row.dataType === 'fromExam' ? (
                      examFieldOptions.length ? (
                        <SearchableSelect
                          className="exams-bulk-select"
                          portal
                          value={row.examFieldKey || ''}
                          options={examFieldOptions}
                          placeholder="Exam field…"
                          searchThreshold={8}
                          ariaLabel={`Row ${i + 1} exam field`}
                          onChange={(next) => update(row.rid, { examFieldKey: next })}
                        />
                      ) : (
                        <span
                          className="exams-bulk-static-chip"
                          title="Open bulk add from a center list"
                        >
                          No exam fields
                        </span>
                      )
                    ) : DATE_LINK_TYPES.has(row.dataType) ? (
                      <SearchableSelect
                        className="exams-bulk-select"
                        portal
                        value={row.scheduleRole || ''}
                        options={SCHEDULE_ROLE_OPTIONS}
                        searchThreshold={8}
                        ariaLabel={`Row ${i + 1} date chip role (Upcoming / Today / Last 7 days)`}
                        onChange={(next) => update(row.rid, { scheduleRole: next })}
                      />
                    ) : row.dataType === 'linked' ? (
                      <span
                        className="exams-bulk-static-chip"
                        title="Linked columns are managed in Groups"
                      >
                        {rows.find((r) => r.rid === row.linkedRid)?.label.trim() ||
                          'Linked field'}
                      </span>
                    ) : row.dataType === 'combined' && openCombinedModal ? (
                      <button
                        type="button"
                        className="exams-bulk-static-chip"
                        onClick={() => openCombinedModal(row.rid)}
                        title={`Joins ${(row.combineKeys || []).join(' + ')} with "${row.combineSeparator ?? ', '}" · click to edit`}
                      >
                        {(row.combineKeys || []).join(row.combineSeparator || ', ') || 'Parts'}
                      </button>
                    ) : row.dataType === 'combined' ? (
                      <span
                        className="exams-bulk-static-chip"
                        title={`Joins ${(row.combineKeys || []).join(' + ')} with "${row.combineSeparator ?? ', '}"`}
                      >
                        {(row.combineKeys || []).join(row.combineSeparator || ', ') || 'Parts'}
                      </span>
                    ) : row.dataType === 'summary' ? (
                      <button
                        type="button"
                        className="exams-bulk-static-chip"
                        onClick={() => openSummaryModal(row.rid)}
                        title={summaryChipText(row.summary)}
                      >
                        {summaryChipText(row.summary)}
                      </button>
                    ) : row.dataType === 'lookup' ? (
                      <button
                        type="button"
                        className="exams-bulk-static-chip"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          openLookupModal(row.rid);
                        }}
                        title={lookupChipText({
                          view: row.lookupFromView,
                          column: row.lookupFromColumn,
                          match: row.lookupFromMatch,
                        })}
                      >
                        {lookupChipText({
                          view: row.lookupFromView,
                          column: row.lookupFromColumn,
                          match: row.lookupFromMatch,
                        })}
                      </button>
                    ) : row.dataType === 'formula' ? (
                      <span
                        className="exams-bulk-static-chip"
                        title="Expression goes in the Options column"
                      >
                        Formula
                      </span>
                    ) : isPhone ? (
                      <span
                        className="exams-bulk-static-chip"
                        title="Exact-match a source table by this phone number. Link fill columns in Groups."
                      >
                        Phone match
                      </span>
                    ) : row.dataType === 'smartPick' ? (
                      <span
                        className="exams-bulk-static-chip"
                        title="Smart pick always reads rows from a table; set Table and Column"
                      >
                        Table lookup
                      </span>
                    ) : needsOptions &&
                      CHOICE_FIELD_TYPES.has(row.dataType) &&
                      !row.lockOptions ? (
                      <SearchableSelect
                        className="exams-bulk-select"
                        portal
                        value={row.optionsSource || 'manual'}
                        options={OPTIONS_SOURCES}
                        searchThreshold={8}
                        ariaLabel={`Row ${i + 1} options source`}
                        onChange={(next) => update(row.rid, { optionsSource: next })}
                      />
                    ) : (
                      <input
                        type="text"
                        disabled
                        placeholder={needsOptions ? 'Typed' : '—'}
                        aria-hidden="true"
                        tabIndex={-1}
                      />
                    )}
                  </td>

                  {/* ---- Table ---- */}
                  <td data-label="Table">
                    {isPhone ||
                    (needsOptions &&
                      !row.lockOptions &&
                      effectiveSource(row) === 'table' &&
                      (CHOICE_FIELD_TYPES.has(row.dataType) ||
                        row.dataType === 'smartPick')) ? (
                      <SearchableSelect
                        className="exams-bulk-select"
                        portal
                        value={row.lookupTable}
                        options={[
                          ...(isPhone ? [{ value: '', label: 'No lookup' }] : []),
                          ...lookupSources.map((t) => ({
                            value: t.table,
                            label: t.label,
                          })),
                        ]}
                        placeholder={
                          lookupSources.length ? 'Select table…' : 'No tables'
                        }
                        searchThreshold={8}
                        disabled={lookupSources.length === 0}
                        ariaLabel={`Row ${i + 1} source table`}
                        onChange={(next) =>
                          update(row.rid, {
                            lookupTable: next,
                            lookupColumn: '',
                            lookupDetail: '',
                          })
                        }
                      />
                    ) : (
                      <input
                        type="text"
                        disabled
                        placeholder="—"
                        aria-hidden="true"
                        tabIndex={-1}
                      />
                    )}
                  </td>

                  {/* ---- Column ---- */}
                  <td data-label="Column">
                    {isPhone ||
                    (needsOptions &&
                      !row.lockOptions &&
                      effectiveSource(row) === 'table' &&
                      (CHOICE_FIELD_TYPES.has(row.dataType) ||
                        row.dataType === 'smartPick')) ? (
                      <SearchableSelect
                        className="exams-bulk-select"
                        portal
                        value={row.lookupColumn}
                        options={(
                          lookupSources.find((t) => t.table === row.lookupTable)?.columns ||
                          []
                        ).map((c) => ({ value: c.key, label: c.label }))}
                        placeholder={
                          row.lookupTable
                            ? isPhone
                              ? 'Match column…'
                              : 'Select column…'
                            : '—'
                        }
                        searchPlaceholder="Search columns…"
                        searchThreshold={6}
                        disabled={!row.lookupTable}
                        ariaLabel={`Row ${i + 1} source column`}
                        onChange={(next) => update(row.rid, { lookupColumn: next })}
                      />
                    ) : (
                      <input
                        type="text"
                        disabled
                        placeholder="—"
                        aria-hidden="true"
                        tabIndex={-1}
                      />
                    )}
                  </td>

                  {/* ---- Options ---- */}
                  <td data-label="Options" className="exams-bulk-options-cell">
                    {row.dataType === 'linked' ? (
                      <span
                        className={`exams-bulk-static-chip${cellError(i, 'optionsText') ? ' invalid' : ''}`}
                        title="Edit this link in Groups"
                      >
                        {row.linkedColumn
                          ? columnLabel(
                              rows.find((r) => r.rid === row.linkedRid)?.lookupTable,
                              row.linkedColumn,
                            )
                          : 'Set in Groups'}
                      </span>
                    ) : needsOptions &&
                      !row.lockOptions &&
                      effectiveSource(row) === 'config' ? (
                      <>
                        <SearchableSelect
                          className="exams-bulk-select"
                          portal
                          value={row.configListId}
                          options={configListChoices}
                          placeholder={
                            configListChoices.length
                              ? 'Pick a Config list…'
                              : 'No Config lists yet'
                          }
                          searchPlaceholder="Search lists…"
                          searchThreshold={6}
                          disabled={configListChoices.length === 0}
                          ariaLabel={`Row ${i + 1} Config list`}
                          onChange={(next) => update(row.rid, { configListId: next })}
                        />
                        {row.configListId && (
                          <span
                            className="exams-bulk-hint"
                            title={(
                              getConfigListById(row.configListId)?.options || []
                            )
                              .map((o) => o.label)
                              .join(', ')}
                          >
                            Live:{' '}
                            {(getConfigListById(row.configListId)?.options || [])
                              .map((o) => o.label)
                              .join(', ') || 'list missing'}
                          </span>
                        )}
                      </>
                    ) : needsOptions &&
                      !row.lockOptions &&
                      effectiveSource(row) === 'table' ? (
                      <>
                        <input
                          type="text"
                          disabled
                          placeholder="Read from the table"
                          aria-hidden="true"
                          tabIndex={-1}
                        />
                        {cellError(i, 'optionsText') && (
                          <span className="exams-bulk-err">
                            {cellError(i, 'optionsText')}
                          </span>
                        )}
                      </>
                    ) : isPhone && row.lookupTable ? (
                      <>
                        <span
                          className="exams-bulk-static-chip"
                          title="Link fill columns with Groups after this phone match is set"
                        >
                          Link via Groups
                        </span>
                        {cellError(i, 'optionsText') && (
                          <span className="exams-bulk-err">
                            {cellError(i, 'optionsText')}
                          </span>
                        )}
                      </>
                    ) : needsOptions &&
                      !row.lockOptions &&
                      effectiveSource(row) === 'userTags' ? (
                      <TagPickCellButton
                        value={row.userTagIds || []}
                        tags={assignableTags}
                        invalid={Boolean(cellError(i, 'optionsText'))}
                        errorText={cellError(i, 'optionsText') || ''}
                        ariaLabel={`Row ${i + 1} user tags`}
                        onChange={(next) => update(row.rid, { userTagIds: next })}
                      />
                    ) : row.dataType === 'formula' ? (
                      <>
                        <input
                          type="text"
                          data-col="formula"
                          value={row.formula || ''}
                          placeholder="e.g. {date_total_center} / {days_total_center} * 100"
                          className={cellError(i, 'formula') ? 'invalid' : ''}
                          onChange={(e) => update(row.rid, { formula: e.target.value })}
                          onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                          aria-label={`Row ${i + 1} formula`}
                          spellCheck={false}
                        />
                        {cellError(i, 'formula') && (
                          <span className="exams-bulk-err">{cellError(i, 'formula')}</span>
                        )}
                      </>
                    ) : (
                      <input
                        type="text"
                        data-col="options"
                        onPaste={(e) => handlePaste(e, row.rid, 'options')}
                        value={row.optionsText}
                        disabled={!needsOptions || row.lockOptions}
                        title={
                          row.lockOptions
                            ? 'Options come from another source; edit them in the single-field editor'
                            : undefined
                        }
                        placeholder={needsOptions ? 'A, B, C' : '—'}
                        className={cellError(i, 'optionsText') ? 'invalid' : ''}
                        onChange={(e) => update(row.rid, { optionsText: e.target.value })}
                        onKeyDown={(e) => handleKeyDown(e, row, isLast)}
                        aria-label={`Row ${i + 1} options`}
                      />
                    )}
                    {cellError(i, 'optionsText') &&
                      effectiveSource(row) !== 'userTags' &&
                      row.dataType !== 'formula' && (
                        <span className="exams-bulk-err">
                          {cellError(i, 'optionsText')}
                        </span>
                      )}
                  </td>

                  {/* ---- Required ---- */}
                  <td className="col-req" data-label="Required">
                    <input
                      type="checkbox"
                      checked={row.autoFill === 'none' && row.required}
                      disabled={row.autoFill !== 'none'}
                      onChange={(e) => update(row.rid, { required: e.target.checked })}
                      aria-label={`Row ${i + 1} required`}
                      title={
                        row.autoFill !== 'none'
                          ? 'Required is off while Auto-fill is set (edit Auto-fill on the field card)'
                          : undefined
                      }
                    />
                  </td>

                  {/* ---- Unique (optional) ---- */}
                  {allowUnique && (
                    <td className="col-req" data-label="Unique">
                      <input
                        type="checkbox"
                        checked={row.unique && UNIQUE_FIELD_TYPES.has(row.dataType)}
                        disabled={!UNIQUE_FIELD_TYPES.has(row.dataType)}
                        onChange={(e) => update(row.rid, { unique: e.target.checked })}
                        aria-label={`Row ${i + 1} unique`}
                        title={
                          UNIQUE_FIELD_TYPES.has(row.dataType)
                            ? 'No two records can share a value'
                            : 'This field type cannot be unique'
                        }
                      />
                    </td>
                  )}

                  {/* ---- Actions ---- */}
                  <td className="col-act">
                    <button
                      type="button"
                      className="exams-bulk-remove"
                      onClick={() => duplicateRow(row.rid)}
                      aria-label={`Duplicate row ${i + 1}`}
                      title="Duplicate row (type, options)"
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      className="exams-bulk-remove"
                      onClick={() => removeRow(row.rid)}
                      aria-label={`Remove row ${i + 1}`}
                      title={
                        row.existingId
                          ? 'Remove field (applies when you Save changes)'
                          : 'Remove row'
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ---- Type-hint tooltip ---- */}
      {tip && (
        <div
          id="exams-bulk-type-tip"
          role="tooltip"
          className="exams-bulk-tooltip"
          style={{
            top: tip.top,
            left: tip.left,
            width: tip.width,
            maxHeight: tip.maxHeight,
          }}
          onMouseEnter={() => clearTimeout(tipTimer.current)}
          onMouseLeave={() => hideTip()}
        >
          <strong>How the Type column is matched</strong>
          <p>
            Pasted text is matched to the dropdown, ignoring case. Use the dropdown name or any
            word beside it. A blank keeps the current type; an unknown word is ignored and
            reported. Formula and composite need the single-field editor.
          </p>
          <ul>
            {TYPE_WORDS.map((t) => (
              <li key={t.value}>
                <span className="exams-bulk-type-name">{t.label}</span>
                <span className="exams-bulk-type-words">{t.words.join(' · ')}</span>
              </li>
            ))}
          </ul>
          <p className="exams-bulk-typeinfo-foot">
            Required: <code>yes</code> / <code>no</code>
          </p>
        </div>
      )}
    </>
  );
}

