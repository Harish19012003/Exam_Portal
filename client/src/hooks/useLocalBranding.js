import { useEffect, useState } from 'react';
import { resolveLocalBrandingUrl } from '../utils/brandingImage';

/**
 * Loads same-origin `/branding/*` mirrors (no API). Re-probes when remote URLs change
 * (upload / remove) so the sidebar picks up the new public files.
 */
export const useLocalBranding = (remoteLogoUrl = '', remoteFaviconUrl = '') => {
  const [local, setLocal] = useState({ logo: '', favicon: '' });

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      resolveLocalBrandingUrl('logo'),
      resolveLocalBrandingUrl('favicon'),
    ]).then(([logo, favicon]) => {
      if (!cancelled) setLocal({ logo, favicon });
    });
    return () => {
      cancelled = true;
    };
  }, [remoteLogoUrl, remoteFaviconUrl]);

  return local;
};
