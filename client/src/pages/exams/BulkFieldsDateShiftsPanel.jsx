import React from 'react';
import { GripVertical, Info, Plus, Trash2 } from 'lucide-react';
import {
  DATE_SHIFT_ALL_DAY_TYPES,
  DATE_SHIFT_SUMMARY_TYPES,
  aggregateShiftValues,
  hexWithAlpha,
  normalizeColumnColor,
  shiftMaxColumnLabel,
  summaryColumnLabel,
} from './dateShiftsConfig';
import { DateShiftPxInput, DateShiftColumnColorPicker } from './DateShiftColumnControls';

/**
 * Date shifts editing panel — the body shown when tab === 'dateShifts'.
 * Renders step 1 (All day), step 2 (Shift columns), step 3 (Summary), and the
 * live preview. Pure presentational; all state and handlers come from BulkFieldsModal.
 */
export function BulkFieldsDateShiftsPanel({
  shiftDraft,
  filledShiftCount,
  shiftMaxCount,
  summaryOn,
  allDayOn,
  summaryHeader,
  allDayHeader,
  columnWidths,
  patchSummary,
  patchAllDay,
  patchColumnWidth,
  addShiftRow,
  updateShiftLabel,
  updateShiftWidth,
  updateShiftMaxEnabled,
  removeShiftRow,
  dragShiftId,
  setDragShiftId,
  dragOverShiftId,
  setDragOverShiftId,
  moveShift,
  nudgeShift,
}) {
  return (
    <div className="exams-bulk-body exams-bulk-date-shifts">
      <div className="exams-date-shifts-layout">
        <section className="exams-date-shifts-panel" aria-label="Date shift columns">
          <p className="exams-date-shifts-flow" aria-hidden="true">
            <span>Shift Max</span>
            <span aria-hidden="true">→</span>
            <span>All day</span>
            <span aria-hidden="true">→</span>
            <span>Shifts</span>
            <span aria-hidden="true">→</span>
            <span>Summary</span>
          </p>

          {/* 1. All day — before date groups */}
          <div className={`exams-date-shifts-step${allDayOn ? ' is-on' : ''}`}>
            <div className="exams-date-shifts-step-head">
              <span className="exams-date-shifts-step-badge">1</span>
              <label className="exams-date-shifts-option-toggle" title="Before all date columns">
                <input
                  type="checkbox"
                  checked={allDayOn}
                  onChange={(e) => {
                    if (e.target.checked) {
                      patchAllDay({
                        enabled: true,
                        type: shiftDraft.allDayColumn?.type || 'max',
                      });
                    } else {
                      patchAllDay({ enabled: false });
                    }
                  }}
                />
                <strong>All day</strong>
              </label>
              <button
                type="button"
                className="exams-bulk-info-btn"
                title="With Summary on: aggregates each date's Summary (Max Day N). With Summary off: aggregates all shift cells across dates. Does not use shift Max columns. Placed before all date columns."
                aria-label="About all-day column"
              >
                <Info size={13} />
              </button>
            </div>
            <div className="exams-date-shifts-type-row">
              <div
                className={`exams-date-shifts-type-seg${allDayOn ? '' : ' is-disabled'}`}
                role="radiogroup"
                aria-label="All-day column type"
                aria-disabled={!allDayOn}
              >
                {DATE_SHIFT_ALL_DAY_TYPES.map((t) => {
                  const active = allDayOn && (shiftDraft.allDayColumn?.type || 'max') === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={!allDayOn}
                      className={`exams-date-shifts-type-btn${active ? ' is-active' : ''}`}
                      onClick={() => patchAllDay({ enabled: true, type: t.value })}
                      title={t.hint}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
              <DateShiftColumnColorPicker
                value={shiftDraft.allDayColumn?.color}
                onChange={(color) => patchAllDay({ color })}
                disabled={!allDayOn}
                label="All day column color"
              />
              <DateShiftPxInput
                label="All day width"
                value={columnWidths.allDay}
                disabled={!allDayOn}
                onChange={(px) => patchColumnWidth('allDay', px)}
              />
            </div>
            {allDayOn && (shiftDraft.allDayColumn?.type || 'max') === 'custom' && (
              <input
                type="text"
                className="exams-date-shifts-custom-input"
                value={shiftDraft.allDayColumn?.customLabel || ''}
                onChange={(e) => patchAllDay({ customLabel: e.target.value })}
                placeholder="Type column name"
                aria-label="Custom all-day column name"
                autoFocus
              />
            )}
          </div>

          {/* 2. Shift columns — repeat under each date */}
          <div className="exams-date-shifts-step is-core">
            <div className="exams-date-shifts-step-head">
              <span className="exams-date-shifts-step-badge">2</span>
              <h3 className="exams-date-shifts-panel-title">
                Shift columns
                <button
                  type="button"
                  className="exams-bulk-info-btn"
                  title="Type each column name. The same set repeats under every exam date on Center list. Turn on Max to also add a Max column for that shift across all dates."
                  aria-label="About shift columns"
                >
                  <Info size={13} />
                </button>
              </h3>
              <button
                type="button"
                className="exams-btn secondary compact"
                onClick={() => addShiftRow()}
              >
                <Plus size={14} /> Add
              </button>
            </div>

            <div className="exams-date-shifts-list" role="list">
              {shiftDraft.shifts.map((shift, index) => {
                const isLast = index === shiftDraft.shifts.length - 1;
                const dragging = dragShiftId === shift.id;
                const dragOver =
                  dragOverShiftId === shift.id && dragShiftId && dragShiftId !== shift.id;
                const maxOn = Boolean(shift.maxEnabled);
                const shiftLabel = String(shift.label || '').trim() || `Shift ${index + 1}`;
                return (
                  <div
                    key={shift.id}
                    className={`exams-date-shifts-row${dragging ? ' is-dragging' : ''}${dragOver ? ' is-drag-over' : ''}${maxOn ? ' has-max' : ''}`}
                    role="listitem"
                    onDragOver={(e) => {
                      if (!dragShiftId) return;
                      e.preventDefault();
                      if (dragOverShiftId !== shift.id) setDragOverShiftId(shift.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      moveShift(dragShiftId, shift.id);
                      setDragShiftId(null);
                      setDragOverShiftId(null);
                    }}
                  >
                    <button
                      type="button"
                      className="exams-date-shifts-grip"
                      draggable
                      data-shift-grip={shift.id}
                      onDragStart={(e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', shift.id);
                        setDragShiftId(shift.id);
                      }}
                      onDragEnd={() => {
                        setDragShiftId(null);
                        setDragOverShiftId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                          e.preventDefault();
                          nudgeShift(shift.id, e.key === 'ArrowUp' ? -1 : 1);
                        }
                      }}
                      aria-label={`Reorder shift ${index + 1}. Drag, or press Alt and an arrow key`}
                      title="Drag to reorder (Alt + ↑ / ↓)"
                    >
                      <GripVertical size={15} aria-hidden="true" />
                    </button>
                    <span className="exams-date-shifts-num" aria-hidden="true">
                      {index + 1}
                    </span>
                    <input
                      type="text"
                      value={shift.label}
                      onChange={(e) => updateShiftLabel(shift.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        if (isLast) addShiftRow(shift.id);
                        else {
                          const next = e.currentTarget
                            .closest('.exams-date-shifts-row')
                            ?.nextElementSibling?.querySelector('input[type="text"]');
                          next?.focus();
                        }
                      }}
                      placeholder="Shift column name"
                      aria-label={`Shift column ${index + 1} label`}
                      className="exams-date-shifts-input"
                      autoFocus={
                        index === 0 &&
                        !String(shift.label || '').trim() &&
                        shiftDraft.shifts.length === 1
                      }
                    />
                    <label
                      className={`exams-date-shifts-max-toggle${maxOn ? ' is-on' : ''}`}
                      title={`Add ${shiftMaxColumnLabel({ label: shiftLabel })} — max of this shift across all exam dates`}
                    >
                      <input
                        type="checkbox"
                        checked={maxOn}
                        onChange={(e) => updateShiftMaxEnabled(shift.id, e.target.checked)}
                        aria-label={`Enable Max column for ${shiftLabel}`}
                      />
                      <span>Max</span>
                    </label>
                    <DateShiftPxInput
                      label={`Shift ${index + 1} width`}
                      value={shift.width ?? columnWidths.shift}
                      onChange={(px) => updateShiftWidth(shift.id, px)}
                    />
                    <button
                      type="button"
                      className="exams-bulk-remove"
                      onClick={() => removeShiftRow(shift.id)}
                      aria-label={`Remove shift ${index + 1}`}
                      title="Remove"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Summary — after shifts under each date */}
          <div className={`exams-date-shifts-step${summaryOn ? ' is-on' : ''}`}>
            <div className="exams-date-shifts-step-head">
              <span className="exams-date-shifts-step-badge">3</span>
              <label
                className="exams-date-shifts-option-toggle"
                title="After the shifts for each date"
              >
                <input
                  type="checkbox"
                  checked={summaryOn}
                  onChange={(e) => {
                    if (e.target.checked) {
                      patchSummary({
                        enabled: true,
                        type: shiftDraft.summaryColumn?.type || 'max',
                      });
                    } else {
                      patchSummary({ enabled: false });
                    }
                  }}
                />
                <strong>Summary</strong>
              </label>
              <button
                type="button"
                className="exams-bulk-info-btn"
                title="One read-only column after the shifts for each date (e.g. Max Day 1), computed from that day's shift values."
                aria-label="About summary column"
              >
                <Info size={13} />
              </button>
            </div>
            <div className="exams-date-shifts-type-row">
              <div
                className={`exams-date-shifts-type-seg${summaryOn ? '' : ' is-disabled'}`}
                role="radiogroup"
                aria-label="Summary column type"
                aria-disabled={!summaryOn}
              >
                {DATE_SHIFT_SUMMARY_TYPES.map((t) => {
                  const active =
                    summaryOn && (shiftDraft.summaryColumn?.type || 'max') === t.value;
                  return (
                    <button
                      key={t.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={!summaryOn}
                      className={`exams-date-shifts-type-btn${active ? ' is-active' : ''}`}
                      onClick={() => patchSummary({ enabled: true, type: t.value })}
                      title={t.hint}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
              <DateShiftColumnColorPicker
                value={shiftDraft.summaryColumn?.color}
                onChange={(color) => patchSummary({ color })}
                disabled={!summaryOn}
                label="Summary column color"
              />
              <DateShiftPxInput
                label="Summary width"
                value={columnWidths.summary}
                disabled={!summaryOn}
                onChange={(px) => patchColumnWidth('summary', px)}
              />
            </div>
            {summaryOn && (shiftDraft.summaryColumn?.type || 'max') === 'custom' && (
              <input
                type="text"
                className="exams-date-shifts-custom-input"
                value={shiftDraft.summaryColumn?.customLabel || ''}
                onChange={(e) => patchSummary({ customLabel: e.target.value })}
                placeholder="Type column name"
                aria-label="Custom summary column name"
                autoFocus
              />
            )}
          </div>
        </section>

        {/* ---- Live preview ---- */}
        <aside className="exams-date-shifts-preview-panel" aria-label="Column preview">
          <header className="exams-date-shifts-panel-head">
            <h3 className="exams-date-shifts-panel-title">
              How it looks
              <button
                type="button"
                className="exams-bulk-info-btn"
                title={`Each selected date gets this group. Renaming a date later keeps the values. Dates are chosen later on the Center list. ${filledShiftCount} shift${filledShiftCount === 1 ? '' : 's'}${summaryOn ? ` + ${summaryHeader}` : ''} per date.${shiftMaxCount ? ` ${shiftMaxCount} shift Max column${shiftMaxCount === 1 ? '' : 's'} before date groups.` : ''}${allDayOn ? ` ${allDayHeader} sits before all date columns.` : ''}`}
                aria-label="About preview"
              >
                <Info size={13} />
              </button>
            </h3>
          </header>

          <div className="exams-date-shifts-sheet" role="presentation">
            <div className="exams-date-shifts-sheet-scroll">
              {(() => {
                const filledShifts = shiftDraft.shifts.filter((s) =>
                  String(s.label || '').trim(),
                );
                const maxShifts = filledShifts.filter((s) => s.maxEnabled);
                const labels = filledShifts.map((s) => String(s.label).trim());
                const days = [
                  { key: 'd1', title: '10-Nov-2026', dayIndex: 1 },
                  { key: 'd2', title: '11-Nov-2026', dayIndex: 2 },
                ];
                const colCount = Math.max(labels.length + (summaryOn ? 1 : 0), 1);
                const sampleVals = (di) => labels.map((_, i) => 8 + ((di + i) % 3));
                const summaryType = shiftDraft.summaryColumn?.type || 'max';
                // Summary on → All day from day Summaries; off → from all shift cells.
                const daySummaryVals = summaryOn
                  ? days.map((_, di) => aggregateShiftValues(summaryType, sampleVals(di)))
                  : [];
                const allShiftVals = days.flatMap((_, di) => sampleVals(di));
                const allDaySourceVals = summaryOn ? daySummaryVals : allShiftVals;
                const allDaySample = aggregateShiftValues(
                  shiftDraft.allDayColumn?.type || 'max',
                  allDaySourceVals.filter((v) => typeof v === 'number'),
                );
                const emptyDay = labels.length === 0 && !summaryOn;
                const allDayColor = normalizeColumnColor(shiftDraft.allDayColumn?.color);
                const summaryColor = normalizeColumnColor(shiftDraft.summaryColumn?.color);
                const tintStyle = (hex) =>
                  hex
                    ? { color: hex, backgroundColor: hexWithAlpha(hex, 0.12) }
                    : undefined;
                const leadColSpan = maxShifts.length + (allDayOn ? 1 : 0);
                return (
                  <table className="exams-date-shifts-sheet-table">
                    <thead>
                      <tr>
                        {leadColSpan > 0 && (
                          <th
                            colSpan={leadColSpan}
                            className="exams-date-shifts-lead-group"
                          >
                            Across dates
                          </th>
                        )}
                        {days.map((d) => (
                          <th key={d.key} colSpan={colCount}>
                            {d.title}
                          </th>
                        ))}
                      </tr>
                      <tr>
                        {maxShifts.map((shift) => (
                          <th
                            key={`smax-${shift.id}`}
                            className="is-max exams-date-shifts-shift-max"
                            style={tintStyle(normalizeColumnColor(shift.color))}
                          >
                            {shiftMaxColumnLabel(shift)}
                          </th>
                        ))}
                        {allDayOn && (
                          <th
                            className="is-max exams-date-shifts-all-day"
                            style={tintStyle(allDayColor)}
                          >
                            {allDayHeader}
                          </th>
                        )}
                        {days.flatMap((d) =>
                          emptyDay
                            ? [
                                <th key={`${d.key}-empty`} className="is-empty">
                                  Add a shift name →
                                </th>,
                              ]
                            : [
                                ...labels.map((label, i) => (
                                  <th key={`${d.key}-s${i}`}>{label}</th>
                                )),
                                ...(summaryOn
                                  ? [
                                      <th
                                        key={`${d.key}-sum`}
                                        className="is-max"
                                        style={tintStyle(summaryColor)}
                                      >
                                        {summaryColumnLabel(
                                          shiftDraft.summaryColumn,
                                          d.dayIndex,
                                        )}
                                      </th>,
                                    ]
                                  : []),
                              ],
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        {maxShifts.map((shift) => {
                          const shiftIndex = filledShifts.findIndex((s) => s.id === shift.id);
                          const acrossDates = days.map((_, di) => sampleVals(di)[shiftIndex]);
                          return (
                            <td
                              key={`smax-v-${shift.id}`}
                              className="is-max exams-date-shifts-shift-max"
                              style={tintStyle(normalizeColumnColor(shift.color))}
                            >
                              {aggregateShiftValues('max', acrossDates)}
                            </td>
                          );
                        })}
                        {allDayOn && (
                          <td
                            className="is-max exams-date-shifts-all-day"
                            style={tintStyle(allDayColor)}
                          >
                            {allDaySample}
                          </td>
                        )}
                        {days.flatMap((d, di) => {
                          const vals = sampleVals(di);
                          return emptyDay
                            ? [
                                <td key={`${d.key}-v`} className="is-empty">
                                  —
                                </td>,
                              ]
                            : [
                                ...vals.map((v, i) => (
                                  <td key={`${d.key}-v${i}`}>{v}</td>
                                )),
                                ...(summaryOn
                                  ? [
                                      <td
                                        key={`${d.key}-vmax`}
                                        className="is-max"
                                        style={tintStyle(summaryColor)}
                                      >
                                        {aggregateShiftValues(
                                          shiftDraft.summaryColumn?.type || 'max',
                                          vals,
                                        )}
                                      </td>,
                                    ]
                                  : []),
                              ];
                        })}
                      </tr>
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
