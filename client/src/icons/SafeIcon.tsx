import { useEffect, useState } from 'react';
import { Icon, type IconProps } from '@iconify/react';
import { ensureIcons, isIconReady } from './setupIconify';

/**
 * Iconify Icon that never re-requests the same name.
 * Offline-registered UI icons render immediately; others batch-load once.
 */
export function SafeIcon({ icon, ...rest }: IconProps) {
  const name = typeof icon === 'string' ? icon.trim() : '';
  const [ready, setReady] = useState(() => isIconReady(name));

  useEffect(() => {
    if (!name || !name.includes(':')) {
      setReady(false);
      return undefined;
    }
    if (isIconReady(name)) {
      setReady(true);
      return undefined;
    }
    setReady(false);
    ensureIcons([name]);
    const id = window.setInterval(() => {
      if (isIconReady(name)) {
        window.clearInterval(id);
        setReady(true);
      }
    }, 40);
    const stop = window.setTimeout(() => window.clearInterval(id), 6000);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(stop);
    };
  }, [name]);

  if (!name) return null;
  // Do not mount Iconify's auto-fetcher until data is local (stops CDN spam on remount).
  if (!ready) {
    return <span className={rest.className} aria-hidden="true" />;
  }

  return <Icon icon={name} {...rest} />;
}
