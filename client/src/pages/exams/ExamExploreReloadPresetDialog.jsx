import React from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, X } from 'lucide-react';
import { SearchableSelect } from './SearchableSelect';

/**
 * Portal dialog for "Reload this page from preset".
 * Extracted from ExamExplorePage to keep the main page under 2 200 lines.
 *
 * Props
 * ─────
 * isOpen              boolean
 * onClose             () => void
 * creating            boolean  — disable buttons while the API call is in flight
 * viewTitle           string   — e.g. "Center List"
 * viewPresets         Preset[] — presets available for the current view
 * reloadPresetId      string   — currently-selected preset id
 * onReloadPresetIdChange (id: string) => void
 * onReload            (preset: Preset) => void
 */
export function ExamExploreReloadPresetDialog({
  isOpen,
  onClose,
  creating,
  viewTitle,
  viewPresets,
  reloadPresetId,
  onReloadPresetIdChange,
  onReload,
}) {
  if (!isOpen) return null;

  return createPortal(
    <div
      className="exam-explore-reload-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !creating) onClose();
      }}
    >
      <div
        className="exam-explore-reload-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="exam-explore-reload-title"
      >
        <div className="exam-explore-reload-head">
          <h2 id="exam-explore-reload-title">
            <RotateCcw size={18} strokeWidth={2} aria-hidden="true" />
            Reload {viewTitle} from preset
          </h2>
          <button
            type="button"
            className="exams-drawer-close"
            onClick={onClose}
            disabled={creating}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <p className="exam-explore-reload-copy">
          Removes this page&apos;s current fields and Unique import settings, then loads the
          chosen preset from scratch. Center rows stay; values for removed columns are
          hidden. Pick the preset for this page, then confirm.
        </p>
        <label className="exam-explore-reload-field">
          <span>Preset</span>
          <SearchableSelect
            ariaLabel="Preset to reload from"
            value={reloadPresetId}
            onChange={onReloadPresetIdChange}
            options={(viewPresets || []).map((p) => ({
              value: p.id,
              label: `${p.name || p.serviceValue} · ${p.fieldCount ?? (p.fields || []).length} fields`,
            }))}
            searchThreshold={6}
            placeholder="Choose a preset…"
          />
        </label>
        <div className="exam-explore-reload-actions">
          <button
            type="button"
            className="exams-btn secondary"
            onClick={onClose}
            disabled={creating}
          >
            Cancel
          </button>
          <button
            type="button"
            className="exams-btn primary"
            disabled={creating || !reloadPresetId}
            onClick={() => {
              const preset = (viewPresets || []).find((p) => p.id === reloadPresetId);
              if (preset) onReload(preset);
            }}
          >
            {creating ? 'Reloading…' : 'Continue…'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
