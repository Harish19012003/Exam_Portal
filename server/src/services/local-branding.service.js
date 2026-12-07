/**
 * Mirrors logo / favicon into the Vite `client/public/branding` folder so the SPA
 * can load them from same-origin static files when Cloudinary / the API is down.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppError } from '../core/errors.js';
import { ERROR_CODES } from '@exam-view/shared';
import { BRANDING_KINDS } from '../api/v1/settings/platform-settings.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** Prefer env override; default is the monorepo client public branding dir. */
export const getBrandingDir = () => {
  if (process.env.BRANDING_PUBLIC_DIR) {
    return path.resolve(process.env.BRANDING_PUBLIC_DIR);
  }
  return path.resolve(__dirname, '../../../client/public/branding');
};

const EXT_BY_MIME = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
};

const META_FILE = 'meta.json';

const assertKind = (kind) => {
  if (!BRANDING_KINDS.includes(kind)) {
    throw new AppError('Unknown branding image', 400, ERROR_CODES.VALIDATION_ERROR);
  }
};

const readMeta = async (dir) => {
  try {
    const raw = await fs.readFile(path.join(dir, META_FILE), 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeMeta = async (dir, meta) => {
  await fs.writeFile(path.join(dir, META_FILE), `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
};

/** Public path the SPA requests (served by Vite from public/). */
export const publicBrandingPath = (kind, ext, updatedAt) => {
  const q = updatedAt ? `?v=${encodeURIComponent(String(updatedAt))}` : '';
  return `/branding/${kind}${ext}${q}`;
};

export const writeLocalBranding = async (kind, buffer, mimeType) => {
  assertKind(kind);
  const ext = EXT_BY_MIME[String(mimeType || '').toLowerCase()];
  if (!ext) {
    throw new AppError('Please choose a PNG, JPG, WebP or SVG image', 400, ERROR_CODES.VALIDATION_ERROR);
  }
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Empty image upload', 400, ERROR_CODES.VALIDATION_ERROR);
  }
  if (buffer.length > 2 * 1024 * 1024) {
    throw new AppError('That image is too large (max 2 MB)', 400, ERROR_CODES.VALIDATION_ERROR);
  }

  const dir = getBrandingDir();
  await fs.mkdir(dir, { recursive: true });

  const meta = await readMeta(dir);
  // Drop previous extension for this kind so we don't leave stale logo.png next to logo.webp.
  for (const e of ['.png', '.jpg', '.jpeg', '.webp', '.svg']) {
    const prev = path.join(dir, `${kind}${e}`);
    try {
      await fs.unlink(prev);
    } catch {
      /* not present */
    }
  }

  const fileName = `${kind}${ext}`;
  await fs.writeFile(path.join(dir, fileName), buffer);

  const updatedAt = Date.now();
  meta[kind] = fileName;
  meta.updatedAt = updatedAt;
  await writeMeta(dir, meta);

  // Favicon: also refresh the bootstrap icon Vite serves before React runs.
  if (kind === 'favicon') {
    const bootstrap = path.resolve(dir, '..', ext === '.svg' ? 'favicon.svg' : 'favicon.webp');
    try {
      await fs.writeFile(bootstrap, buffer);
    } catch {
      /* non-fatal — primary path is /branding/favicon.* */
    }
  }

  return {
    kind,
    fileName,
    public_path: publicBrandingPath(kind, ext, updatedAt),
    updatedAt,
  };
};

export const removeLocalBranding = async (kind) => {
  assertKind(kind);
  const dir = getBrandingDir();
  const meta = await readMeta(dir);

  for (const e of ['.png', '.jpg', '.jpeg', '.webp', '.svg']) {
    try {
      await fs.unlink(path.join(dir, `${kind}${e}`));
    } catch {
      /* ignore */
    }
  }

  delete meta[kind];
  meta.updatedAt = Date.now();
  try {
    await fs.mkdir(dir, { recursive: true });
    await writeMeta(dir, meta);
  } catch {
    /* ignore */
  }

  return { kind, removed: true, updatedAt: meta.updatedAt };
};

export const getLocalBrandingMeta = async () => {
  const dir = getBrandingDir();
  const meta = await readMeta(dir);
  const out = { updatedAt: meta.updatedAt || 0, logo: null, favicon: null };
  for (const kind of BRANDING_KINDS) {
    const fileName = meta[kind];
    if (!fileName || typeof fileName !== 'string') continue;
    try {
      await fs.access(path.join(dir, fileName));
      const ext = path.extname(fileName) || '.webp';
      out[kind] = publicBrandingPath(kind, ext, meta.updatedAt);
    } catch {
      /* missing file */
    }
  }
  return out;
};
