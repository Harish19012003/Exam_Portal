/**
 * Branding images are uploaded as the original, but shown as small optimized copies (Cloudinary builds each
 * once, then its CDN serves it from cache), so delivery bandwidth stays tiny.
 *
 * Uploads are also mirrored into `/branding/*` (Vite public) so the SPA can still show logo/favicon
 * when the API / Cloudinary is unreachable.
 */
export const MAX_BRANDING_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];

export const validateBrandingFile = (file) => {
  if (!file || !ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Please choose a PNG, JPG, WebP or SVG image');
  }
  if (file.size > MAX_BRANDING_BYTES) {
    throw new Error('That image is too large (max 2 MB)');
  }
};

const withTransform = (url, transform) => {
  if (!url || typeof url !== 'string') {return '';}
  if (url.startsWith('/branding/')) return url;
  const marker = '/image/upload/';
  const at = url.indexOf(marker);
  if (!url.includes('res.cloudinary.com') || at === -1) {return url;}
  return `${url.slice(0, at + marker.length)}${transform}/${url.slice(at + marker.length)}`;
};

/** Sidebar / login logo: fits inside 160x160 (2x of the largest use), keeps aspect ratio and transparency. */
export const optimizedLogoUrl = (url) => withTransform(url, 'c_fit,w_160,h_160,f_auto,q_auto');

/** Browser-tab icon: a small square PNG (favicons need a widely supported format). */
export const optimizedFaviconUrl = (url) => withTransform(url, 'c_pad,w_64,h_64,f_png');

let metaPromise = null;
let metaCache = null;

const readMetaFile = async ({ bust = false } = {}) => {
  if (!bust && metaCache) return metaCache;
  if (!bust && metaPromise) return metaPromise;

  metaPromise = fetch('/branding/meta.json', bust ? { cache: 'no-store' } : undefined)
    .then(async (res) => {
      if (!res.ok) return {};
      const meta = await res.json();
      metaCache = meta && typeof meta === 'object' ? meta : {};
      return metaCache;
    })
    .catch(() => metaCache || {})
    .finally(() => {
      metaPromise = null;
    });

  return metaPromise;
};

/** Drop the in-memory meta so the next read picks up a newly mirrored file. */
export const refreshLocalBrandingMeta = () => {
  metaCache = null;
  metaPromise = null;
};

/**
 * Read `/branding/meta.json` written by the server mirror (no API).
 * Returns a cache-busted public path, or '' when nothing is mirrored yet.
 * Logo + favicon share one in-flight request.
 */
export const resolveLocalBrandingUrl = async (kind, options = {}) => {
  if (kind !== 'logo' && kind !== 'favicon') return '';
  try {
    const meta = await readMetaFile(options);
    const file = meta?.[kind];
    if (!file || typeof file !== 'string') return '';
    const v = meta.updatedAt ? `?v=${encodeURIComponent(String(meta.updatedAt))}` : '';
    return `/branding/${file}${v}`;
  } catch {
    return '';
  }
};

/** Prefer local public mirror, then Cloudinary / stored URL. */
export const preferBrandingUrl = (localUrl, remoteUrl, optimize = (u) => u) => {
  if (localUrl) return localUrl;
  if (remoteUrl) return optimize(remoteUrl);
  return '';
};
