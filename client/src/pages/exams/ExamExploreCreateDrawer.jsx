import React from 'react';
import { FilePlus2, Plus, X } from 'lucide-react';
import { groupFieldsForLayout } from './examFieldTypes';

export const ExamExploreCreateDrawer = ({
  open,
  onClose,
  label,
  formError,
  createFields,
  renderFieldInput,
  submitting,
  onSubmit,
}) => {
  if (!open) return null;
  return (
    <div className="exams-drawer-overlay" onClick={onClose}>
      <aside
        className="exams-drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Add center"
      >
        <div className="exams-drawer-header">
          <div className="exams-drawer-title-group">
            <h2 className="exams-drawer-title">
              <FilePlus2 size={18} className="exams-drawer-title-icon" />
              <span>Add center</span>
            </h2>
            <p className="exams-drawer-subtitle">{label}</p>
          </div>
          <button type="button" className="exams-drawer-close" onClick={onClose} title="Close" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <form className="exams-drawer-form" onSubmit={onSubmit} noValidate>
          <div className="exams-drawer-body">
            {formError && <div className="exams-form-error">{formError}</div>}
            {groupFieldsForLayout(createFields).map((row) =>
              row.length === 2 ? (
                <div key={`${row[0].id}_${row[1].id}`} className="exams-form-row">
                  {row.map((field) => renderFieldInput(field))}
                </div>
              ) : (
                renderFieldInput(row[0])
              ),
            )}
          </div>
          <div className="exams-drawer-footer">
            <button type="button" className="exams-btn secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="exams-btn primary" disabled={submitting}>
              <Plus size={15} />
              <span>{submitting ? 'Saving…' : 'Add center'}</span>
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
};