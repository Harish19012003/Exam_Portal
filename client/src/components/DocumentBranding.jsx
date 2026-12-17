import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../api/queryKeys';
import { fetchPublicBranding, PLATFORM_DEFAULTS } from '../api/platformSettingsApi';
import { optimizedFaviconUrl, preferBrandingUrl, resolveLocalBrandingUrl } from '../utils/brandingImage';
import { applyHeadingFont } from '../constants/headingFonts';

/**
 * Applies portal name, favicon + heading font on every route (including /login).
 * Uses the public branding endpoint so it works before sign-in.
 * Prefers `/branding/*` static mirrors so the tab icon still works if the API is down.
 */
export const DocumentBranding = () => {
  const { data } = useQuery({
    queryKey: queryKeys.platformBranding,
    queryFn: fetchPublicBranding,
  });
  const portalName = data?.portal_name || PLATFORM_DEFAULTS.portal_name;
  const faviconUrl = data?.favicon_url || '';
  const headingFont = data?.heading_font || '';
  const [localFavicon, setLocalFavicon] = useState('');

  useEffect(() => {
    let cancelled = false;
    resolveLocalBrandingUrl('favicon').then((url) => {
      if (!cancelled) setLocalFavicon(url);
    });
    return () => {
      cancelled = true;
    };
  }, [faviconUrl]);

  useEffect(() => {
    applyHeadingFont(headingFont);
    return () => applyHeadingFont('');
  }, [headingFont]);

  useEffect(() => {
    document.title = portalName;
  }, [portalName]);

  useEffect(() => {
    const link = document.querySelector("link[rel='icon']");
    if (!link) return undefined;
    const original = { href: link.getAttribute('href'), type: link.getAttribute('type') };
    const href = preferBrandingUrl(localFavicon, faviconUrl, optimizedFaviconUrl) || '/favicon.svg';
    link.setAttribute('href', href);
    if (href.endsWith('.svg') || href.includes('favicon.svg')) {
      link.setAttribute('type', 'image/svg+xml');
    } else if (href.includes('.webp')) {
      link.setAttribute('type', 'image/webp');
    } else {
      link.setAttribute('type', 'image/png');
    }
    return () => {
      link.setAttribute('href', original.href || '/favicon.svg');
      if (original.type) link.setAttribute('type', original.type);
      else link.removeAttribute('type');
    };
  }, [faviconUrl, localFavicon]);

  return null;
};
