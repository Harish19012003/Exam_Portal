/**
 * Redis/L1 cache for GET /settings/table-layout/:tableId (org default layouts).
 * One generation for all layout ids — layouts are shared presets, not per-exam dates.
 */
import { logger } from '../../../core/logger.js';
import { getOrSet, getGeneration, bumpGeneration, cacheKey } from '../../../core/cache/index.js';

export const TABLE_LAYOUT_SCOPE = '_table_layouts_';

export const invalidateTableLayoutCache = async () => {
  try {
    await bumpGeneration(TABLE_LAYOUT_SCOPE);
  } catch (error) {
    logger.debug('[cache] table-layout invalidate failed', { errMessage: error?.message });
  }
};

export const cachedTableLayout = async (tableId, loader) => {
  const gen = await getGeneration(TABLE_LAYOUT_SCOPE);
  const key = cacheKey('settings', 'table_layout', gen, String(tableId));
  return getOrSet(key, loader);
};
