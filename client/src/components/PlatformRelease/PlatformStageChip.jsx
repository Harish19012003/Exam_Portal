import React from 'react';
import './PlatformStageChip.css';

/**
 * Compact stage · version chip under the sidebar brand (and footer).
 * Click opens What’s new / caution. Production hides stage in the sidebar.
 */
export const PlatformStageChip = ({
  release,
  onOpen,
  compact = false,
  className = '',
}) => {
  if (!release) return null;
  const showStage = release.is_non_production;
  if (!showStage && !compact) return null;

  const stageShort =
    release.stage_short || release.stage_label || release.stage || '';
  const label = showStage
    ? `${stageShort} · v${release.version}`
    : `v${release.version}`;

  return (
    <button
      type="button"
      className={`pr-chip pr-chip--${release.stage}${compact ? ' pr-chip--compact' : ''} ${className}`.trim()}
      onClick={onOpen}
      title="What’s new and deploy info"
      aria-label={`Platform ${label}. Open release notes.`}
    >
      <span className="pr-chip-dot" aria-hidden="true" />
      <span className="pr-chip-text">{label}</span>
    </button>
  );
};
