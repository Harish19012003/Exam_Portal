import React from 'react';
import { usePlatformSettings } from '../../hooks/usePlatformSettings';
import { usePlatformRelease } from '../../hooks/usePlatformRelease';
import { PlatformStageChip } from '../PlatformRelease';
import './AppFooter.css';

/**
 * App footer (support email from Platform Settings when signed in).
 * variant="bar"      → slim strip inside the dashboard layout (flex-shrink: 0)
 * variant="floating" → fixed to the viewport bottom for full-height public pages (login, 404…)
 * variant="inline"   → plain text, for embedding inside an existing footer
 */
/** Support email from Platform Settings. Only mounted inside the signed-in app shell (the API needs a login). */
const SupportLink = () => {
  const { settings } = usePlatformSettings();
  if (!settings.support_email) return null;
  return (
    <a className="app-footer-support" href={`mailto:${settings.support_email}`}>
      Support: {settings.support_email}
    </a>
  );
};

export const AppFooter = ({ variant = 'bar', release: releaseProp, onOpenRelease }) => {
  const { release: releaseQuery } = usePlatformRelease({
    enabled: variant === 'bar' && !releaseProp,
  });
  const release = releaseProp || releaseQuery;
  const showVersion = Boolean(release?.version);

  // Signed-in shell: support + version chip. Public/inline: nothing (matches dev).
  if (variant !== 'bar') return null;

  const versionChip = showVersion && onOpenRelease ? (
    <PlatformStageChip
      release={release}
      onOpen={onOpenRelease}
      compact
      className="app-footer-chip"
    />
  ) : showVersion ? (
    <span
      className="app-footer-version"
      title={`${release.stage_label} · v${release.version}`}
    >
      {release.is_non_production
        ? `${release.stage_short || release.stage_label} · v${release.version}`
        : `v${release.version}`}
    </span>
  ) : null;

  return (
    <footer className={`app-footer app-footer--${variant}`}>
      <SupportLink />
      {versionChip ? (
        <>
          <span className="app-footer-sep" aria-hidden="true">·</span>
          {versionChip}
        </>
      ) : null}
    </footer>
  );
};
