/**
 * BulkFieldsImportPanel.jsx
 * ─────────────────────────
 * Exam Day import checklist banner extracted from BulkFieldsModal.jsx.
 * Shows the Center list → Exam Day import status and an "Add missing columns" button.
 * Pure presentational; all state and handlers come from props.
 */
import React from 'react';
import { CalendarDays, CheckCircle2, ChevronDown, Plus } from 'lucide-react';
import ExamDayImportChecklist from './ExamDayImportChecklist.jsx';

/**
 * @param {object} props
 * @param {object}   props.examDayImportPlan   — { ready, items, missing } from getExamDayImportFieldPlan
 * @param {boolean|null} props.examDayOpenPref — null = auto, boolean = user choice
 * @param {Function} props.setExamDayOpenPref
 * @param {Function} props.addExamDayImportColumns
 */
export const BulkFieldsImportPanel = ({
  examDayImportPlan,
  examDayOpenPref,
  setExamDayOpenPref,
  addExamDayImportColumns,
}) => {
  const examDayOpen = examDayOpenPref ?? !examDayImportPlan.ready;
  const presentCount = examDayImportPlan.items.filter((it) => it.present).length;

  return (
    <div
      className={`exams-bulk-examday-banner${examDayImportPlan.ready ? ' is-ready' : ''}${examDayOpen ? '' : ' is-collapsed'}`}
      role="region"
      aria-label="Center list import columns"
    >
      <div className="exams-bulk-examday-banner-head">
        <button
          type="button"
          className="exams-bulk-examday-toggle"
          onClick={() => setExamDayOpenPref(!examDayOpen)}
          aria-expanded={examDayOpen}
          aria-controls="exams-bulk-examday-checklist"
          title={examDayOpen ? 'Collapse' : 'Show import columns'}
        >
          <ChevronDown size={16} aria-hidden="true" className="exams-bulk-examday-chevron" />
          <CalendarDays size={15} aria-hidden="true" />
          <span className="exams-bulk-examday-banner-copy">
            <strong>
              Center list → Exam Day import
              <span className="exams-bulk-examday-count">
                {presentCount}/{examDayImportPlan.items.length} columns
              </span>
              {examDayImportPlan.missing.length ? (
                <span className="exams-bulk-examday-missing">
                  {examDayImportPlan.missing.length} missing
                </span>
              ) : null}
            </strong>
            {examDayOpen ? (
              <span
                title={
                  examDayImportPlan.ready
                    ? undefined
                    : 'Center Code and other BCL fields stay via Import from preset.'
                }
              >
                {examDayImportPlan.ready
                  ? 'Ready — on the Exam Day tab, use Import from Center list to fill rows.'
                  : 'Needed so Import from Center list can fill exam date, shift counts, Reached, and status.'}
              </span>
            ) : null}
          </span>
        </button>
        {!examDayImportPlan.ready ? (
          <button
            type="button"
            className="exams-bulk-examday-add-btn"
            onClick={addExamDayImportColumns}
          >
            <Plus size={14} /> Add missing columns
          </button>
        ) : (
          <span className="exams-bulk-examday-ready">
            <CheckCircle2 size={14} aria-hidden="true" /> Ready
          </span>
        )}
      </div>
      {examDayOpen ? (
        <ExamDayImportChecklist plan={examDayImportPlan} id="exams-bulk-examday-checklist" />
      ) : null}
    </div>
  );
};
