/**
 * Pages / tables every signed-in user may view, regardless of group.
 * Stored as one document in the SystemSetting store under SIGNED_IN_ACCESS_KEY.
 */
import { normalizeSignedInIds } from '@exam-view/shared';
import * as settingsRepository from '../settings/settings.repository.js';
import { SIGNED_IN_ACCESS_KEY, invalidateAccessCache } from '../../../core/access.js';

export const getSignedInAccess = async () => {
  const row = await settingsRepository.getSetting(SIGNED_IN_ACCESS_KEY);
  const value = row?.setting_value || {};
  return {
    ids: normalizeSignedInIds(value.ids),
    updatedAt: row?.updated_at || null,
    updatedBy: row?.updated_by || null,
  };
};

export const saveSignedInAccess = async (body, updatedBy) => {
  const ids = normalizeSignedInIds(body?.ids);
  await settingsRepository.upsertSetting(
    SIGNED_IN_ACCESS_KEY,
    { ids },
    'Pages every signed-in user can view',
    updatedBy ? String(updatedBy) : null,
  );
  invalidateAccessCache();
  return getSignedInAccess();
};
