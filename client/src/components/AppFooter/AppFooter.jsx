import React from 'react';
import { usePlatformSettings } from '../../hooks/usePlatformSettings';
import { usePlatformRelease } from '../../hooks/usePlatformRelease';
import { PlatformStageChip } from '../PlatformRelease';
import './AppFooter.css';

/**
 * Credit footer shown at the bottom of every page.
 * variant="bar"      → slim strip inside the dashboard layout (flex-shrink: 0)
 * variant="floating" → fixed to the viewport bottom for full-height public pages (login, 404…)
 * variant="inline"   → plain text, for embedding inside an existing footer
 */
/** Support email from Platform Settings. Only mounted inside the signed-in app shell (the API needs a login). */
const SupportLink = () => {
  const { settings } = usePlatformSettings();
  if (!settings.support_email) return null;
  return (
    <>
      <a className="app-footer-support" href={`mailto:${settings.support_email}`}>
        Support: {settings.support_email}
      </a>
      <span className="app-footer-sep" aria-hidden="true">·</span>
    </>
  );
};

export const AppFooter = ({ variant = 'bar', release: releaseProp, onOpenRelease }) => {
  const { release: releaseQuery } = usePlatformRelease({
    enabled: !releaseProp,
  });
  const release = releaseProp || releaseQuery;
  const showVersion = Boolean(release?.version);

  return (
    <footer className={`app-footer app-footer--${variant}`}>
      {variant === 'bar' && <SupportLink />}
      {showVersion && onOpenRelease && (
        <>
          <PlatformStageChip
            release={release}
            onOpen={onOpenRelease}
            compact
            className="app-footer-chip"
          />
          <span className="app-footer-sep" aria-hidden="true">·</span>
        </>
      )}
      {showVersion && !onOpenRelease && (
        <>
          <span
            className="app-footer-version"
            title={`${release.stage_label} · v${release.version}`}
          >
            {release.is_non_production
              ? `${release.stage_short || release.stage_label} · v${release.version}`
              : `v${release.version}`}
          </span>
          <span className="app-footer-sep" aria-hidden="true">·</span>
        </>
      )}
      <span className="app-footer-name">Parameswaran</span>
    </footer>
  );
};
