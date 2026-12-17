import React from 'react';

/**
 * Shown when the matched service preset has newer field settings than the live table.
 */
export const ExamExplorePresetBanner = ({
  matchedPreset,
  presetDiff,
  creating,
  onUpdateFromPreset,
  onReloadFromStart,
}) => (
  <div className="exam-explore-preset-banner" role="status">
    <span>
      The “{matchedPreset.name}” preset has newer field settings
      {presetDiff.changed.length > 0 && (
        <>
          : {presetDiff.changed.length} field{presetDiff.changed.length === 1 ? '' : 's'} change
          {presetDiff.changed.length === 1 ? 's' : ''} (e.g. {presetDiff.changed[0].label}: {presetDiff.changed[0].from} →{' '}
          {presetDiff.changed[0].to})
        </>
      )}
      {presetDiff.added.length > 0 && (
        <>
          {presetDiff.changed.length > 0 ? ' and ' : ': '}
          {presetDiff.added.length} new field{presetDiff.added.length === 1 ? '' : 's'}
        </>
      )}
      {presetDiff.reordered && (
        <>
          {presetDiff.changed.length > 0 || presetDiff.added.length > 0
            ? '. The fields are also in a different order'
            : ': the fields are in a different order'}
        </>
      )}
      .
    </span>
    <div className="exam-explore-preset-banner-actions">
      <button
        type="button"
        className="exam-explore-create"
        onClick={() => onUpdateFromPreset(matchedPreset)}
        disabled={creating}
      >
        {creating ? 'Updating…' : 'Update from preset'}
      </button>
      <button
        type="button"
        className="exam-explore-create secondary"
        onClick={() => onReloadFromStart(matchedPreset.id)}
        disabled={creating}
      >
        Reload from start
      </button>
    </div>
  </div>
);