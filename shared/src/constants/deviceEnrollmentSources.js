/**
 * Shared enrollment API sources for Device Master.
 *
 * Raw TrustView downloads (large) live in TWO Mongo collections and are
 * **current-shift only + replace**:
 *   - device_transactions          ← type "transactions"
 *   - device_biometric_enrollments ← type "biometric_enrollments"
 *
 * Tabs that read those raw stores: Aadhaar Enrollments, Failed Reason,
 * Non Aadhaar Enrollments. Training does NOT store raw — it summarizes
 * per Param shift into device_training.
 */

export const DEVICE_ENROLLMENT_SOURCE_KEYS = ['transactions', 'biometric_enrollments'];

/** @typedef {'transactions'|'biometric_enrollments'} EnrollmentSourceKey */

/** @type {Record<EnrollmentSourceKey, { key: EnrollmentSourceKey, collection: string, defaultType: string, label: string, canonicalView: string, siblingViews: string[] }>} */
export const DEVICE_ENROLLMENT_SOURCES = {
  transactions: {
    key: 'transactions',
    collection: 'device_transactions',
    defaultType: 'transactions',
    label: 'Transactions',
    canonicalView: 'aadhaar-enrollments',
    siblingViews: ['aadhaar-enrollments', 'aadhaar-failed-reason'],
  },
  biometric_enrollments: {
    key: 'biometric_enrollments',
    collection: 'device_biometric_enrollments',
    defaultType: 'biometric_enrollments',
    label: 'Biometric enrollments',
    canonicalView: 'non-aadhaar-enrollments',
    siblingViews: ['non-aadhaar-enrollments'],
  },
};

/**
 * Tabs that read/write the shared raw enrollment sources.
 * Require filled `currentshift` and always replace the previous shift’s data.
 */
export const DEVICE_ENROLLMENT_RAW_TABS = [
  'aadhaar-enrollments',
  'aadhaar-failed-reason',
  'non-aadhaar-enrollments',
];

export const DEVICE_ENROLLMENT_TAB_SOURCE = {
  'aadhaar-enrollments': 'transactions',
  'aadhaar-failed-reason': 'transactions',
  'non-aadhaar-enrollments': 'biometric_enrollments',
};

export const isEnrollmentSourceTab = (view) =>
  Object.prototype.hasOwnProperty.call(DEVICE_ENROLLMENT_TAB_SOURCE, String(view || '').trim());

/** @deprecated use isEnrollmentSourceTab — same meaning (raw shared stores). */
export const isEnrollmentRawTab = (view) =>
  DEVICE_ENROLLMENT_RAW_TABS.includes(String(view || '').trim());

export const enrollmentSourceByKey = (sourceKey) => {
  const key = String(sourceKey || '').trim();
  return DEVICE_ENROLLMENT_SOURCES[key] || null;
};

/**
 * Resolve which shared raw source a tab uses.
 * @param {string} view
 */
export const resolveEnrollmentSourceKey = (view) => {
  const tab = String(view || '').trim();
  return DEVICE_ENROLLMENT_TAB_SOURCE[tab] || null;
};

export const resolveEnrollmentStorageCollection = (view) => {
  const sourceKey = resolveEnrollmentSourceKey(view);
  if (!sourceKey) return '';
  return DEVICE_ENROLLMENT_SOURCES[sourceKey]?.collection || '';
};

/**
 * Training TrustView type from Param exam mode + Training aadhaarTypes map.
 * @param {{ examAadhaar?: string, aadhaarTypes?: { aadhaar?: string, non_aadhaar?: string } }} ctx
 */
export const resolveTrainingReportType = (ctx = {}) => {
  const mode =
    String(ctx.examAadhaar || '').trim().toLowerCase() === 'aadhaar' ? 'aadhaar' : 'non_aadhaar';
  const types = ctx.aadhaarTypes && typeof ctx.aadhaarTypes === 'object' ? ctx.aadhaarTypes : {};
  const mapped = String(types[mode] || '').trim();
  if (mapped) return mapped;
  return mode === 'aadhaar' ? 'transactions' : 'biometric_enrollments';
};

/** Collections that must exist in Mongo for enrollment raw storage. */
export const DEVICE_ENROLLMENT_SOURCE_COLLECTIONS = DEVICE_ENROLLMENT_SOURCE_KEYS.map((key) => ({
  key,
  collection: DEVICE_ENROLLMENT_SOURCES[key].collection,
  examScoped: true,
}));
