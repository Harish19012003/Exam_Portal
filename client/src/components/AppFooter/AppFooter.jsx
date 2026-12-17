import React from 'react';
import { usePlatformSettings } from '../../hooks/usePlatformSettings';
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

export const AppFooter = ({ variant = 'bar' }) => {
  // Signed-in shell: support link when configured. Public/inline: nothing (no credit name).
  if (variant !== 'bar') return null;

  return (
    <footer className={`app-footer app-footer--${variant}`}>
      <SupportLink />
    </footer>
  );
};
