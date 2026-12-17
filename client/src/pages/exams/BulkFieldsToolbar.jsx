/**
 * BulkFieldsToolbar.jsx
 * ─────────────────────
 * The `exams-bulk-headrow` block extracted from BulkFieldsModal.jsx.
 *
 * Contains:
 *   • Tab selectors (Fields / Date shifts)
 *   • Fields-tab toolbar: search, action buttons, unique import banner, ExamDay import panel
 *   • Date-shifts-tab toolbar: add shift + clear shifts
 *
 * Pure presentational; all state and handlers come from props.
 */
import React from 'react';
import { CalendarDays, Download, Info, Link2, ListPlus, PhoneCall, Plus, Rows3, Search, Sparkles, X } from 'lucide-react';
import { BulkFieldsImportPanel } from './BulkFieldsImportPanel';

export const BulkFieldsToolbar = ({
  // Tab state
  tab,
  setTab,
  showDateShifts,
  showExamDayImport,
  // Counts for tab badges
  rows,
  validation,
  filledShiftCount,
  allowUnique,
  // Fields toolbar
  fieldSearch,
  setFieldSearch,
  addRow,
  maxRows,
  canImportShared,
  canImportFromExam,
  canImportFromPreset,
  openImportModal,
  openSummaryModal,
  hasUniqueImportConfig,
  showCallingStatusCounts = false,
  callingStatusCountsSummary = '',
  openCallingStatusCounts,
  downloadSample,
  clearAll,
  uniqueImportSummary,
  // ExamDay import panel
  examDayImportPlan,
  examDayOpenPref,
  setExamDayOpenPref,
  addExamDayImportColumns,
  // Date shifts toolbar
  addShiftRow,
  clearShifts,
}) => (
  <div className="exams-bulk-headrow">
    {/* ── Tab selectors ─────────────────────────────────────────── */}
    <div className="exams-bulk-tabs" role="tablist" aria-label="Bulk add sections">
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'fields'}
        className={`exams-bulk-tab${tab === 'fields' ? ' active' : ''}`}
        onClick={() => setTab('fields')}
      >
        <ListPlus size={14} /> Fields
        <span className="exams-bulk-tab-count">{rows.filter((r, i) => !validation[i].blank).length}</span>
      </button>
      {showDateShifts && (
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'dateShifts'}
          className={`exams-bulk-tab${tab === 'dateShifts' ? ' active' : ''}`}
          onClick={() => setTab('dateShifts')}
        >
          <CalendarDays size={14} /> Date shifts
          <span className="exams-bulk-tab-count">{filledShiftCount}</span>
        </button>
      )}
    </div>

    {/* ── Fields tab toolbar ────────────────────────────────────── */}
    {tab === 'fields' && (
      <div className="exams-bulk-toolbar">
        <label className="exams-bulk-search">
          <Search size={14} strokeWidth={2} aria-hidden="true" />
          <input
            type="search"
            value={fieldSearch}
            onChange={(e) => setFieldSearch(e.target.value)}
            placeholder="Search fields…"
            aria-label="Search fields by label, key, or type"
          />
          {fieldSearch ? (
            <button
              type="button"
              className="exams-bulk-search-clear"
              onClick={() => setFieldSearch('')}
              aria-label="Clear search"
            >
              <X size={14} strokeWidth={2} />
            </button>
          ) : null}
        </label>
        <span
          className="exams-bulk-tip"
            title={`Columns: Label · Key · Type · Options · Required${allowUnique ? ' · Unique' : ''}. Existing fields are listed first and can be edited in place; a new row's key fills in from its label.`}
        >
          <Info size={14} aria-hidden="true" />
          <span className="exams-bulk-tip-text">Paste rows from Excel or Sheets into any cell.</span>
        </span>
        <span className="exams-bulk-toolbar-actions">
          <button type="button" className="exams-text-add-btn" onClick={() => addRow()} disabled={rows.length >= maxRows}>
            <Plus size={14} /> Add row
          </button>
          {canImportShared && (
            <button
              type="button"
              className="exams-text-add-btn"
              onClick={() => openImportModal(false)}
              title={
                canImportFromPreset
                  ? 'Import shared columns from another field preset'
                  : 'Import shared columns from another exam page'
              }
            >
              <Sparkles size={14} /> {canImportFromPreset ? 'Import from preset' : 'Import from tab'}
            </button>
          )}
          <button
            type="button"
            className="exams-text-add-btn"
            onClick={() => openSummaryModal(null)}
            title="Add a read-only column that joins matching rows from a page you choose"
          >
            <Rows3 size={14} /> Summary column
          </button>
          {canImportShared && (
            <button
              type="button"
              className="exams-text-add-btn"
              onClick={() => openImportModal(true)}
              title={
                hasUniqueImportConfig
                  ? 'Edit unique key and count / sum result fields'
                  : 'Set unique import key and count / sum results'
              }
            >
              <Link2 size={14} /> {hasUniqueImportConfig ? 'Edit unique import' : 'Unique import'}
            </button>
          )}
          {showCallingStatusCounts ? (
            <button
              type="button"
              className="exams-text-add-btn"
              onClick={() => openCallingStatusCounts?.()}
              title="Count Op/Guard Calling rows into number columns by calling status"
            >
              <PhoneCall size={14} /> Calling counts
            </button>
          ) : null}
          <button type="button" className="exams-text-add-btn" onClick={downloadSample}>
            <Download size={14} /> Sample file
          </button>
          <button type="button" className="exams-text-add-btn" onClick={clearAll}>
            Clear all
          </button>
        </span>
      </div>
    )}

    {/* ── Unique import summary banner ──────────────────────────── */}
    {tab === 'fields' && uniqueImportSummary ? (
      <button
        type="button"
        className="exams-bulk-unique-banner"
        onClick={() => canImportShared && openImportModal(true)}
        title="Click to edit Unique import"
      >
        <Link2 size={14} aria-hidden="true" />
        <span>{uniqueImportSummary}</span>
        <span className="exams-bulk-unique-banner-hint">Edit</span>
      </button>
    ) : null}

    {/* Full-width banner so it stays visible even when toolbar buttons overflow */}
    {tab === 'fields' && showCallingStatusCounts ? (
      <button
        type="button"
        className="exams-bulk-unique-banner"
        onClick={() => openCallingStatusCounts?.()}
        title="Count Op/Guard Calling rows into number columns by calling status"
      >
        <PhoneCall size={14} aria-hidden="true" />
        <span>{callingStatusCountsSummary || 'Calling status counts'}</span>
        <span className="exams-bulk-unique-banner-hint">Edit</span>
      </button>
    ) : null}

    {/* ── Exam Day import panel ─────────────────────────────────── */}
    {tab === 'fields' && showExamDayImport && examDayImportPlan ? (
      <BulkFieldsImportPanel
        examDayImportPlan={examDayImportPlan}
        examDayOpenPref={examDayOpenPref}
        setExamDayOpenPref={setExamDayOpenPref}
        addExamDayImportColumns={addExamDayImportColumns}
      />
    ) : null}

    {/* ── Date shifts tab toolbar ───────────────────────────────── */}
    {tab === 'dateShifts' && (
      <div className="exams-bulk-toolbar">
        <span
          className="exams-bulk-tip"
          title="Define shift column labels once. On Center list, each selected exam date gets this same set. Renaming a date later keeps the shift values. Labels are yours — nothing is hardcoded."
        >
          <Info size={14} aria-hidden="true" />
        </span>
        <span className="exams-bulk-toolbar-actions">
          <button type="button" className="exams-text-add-btn" onClick={() => addShiftRow()}>
            <Plus size={14} /> Add shift
          </button>
          <button type="button" className="exams-text-add-btn" onClick={clearShifts}>
            Clear shifts
          </button>
        </span>
      </div>
    )}
  </div>
);
