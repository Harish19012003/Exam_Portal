/**
 * Central “Fetch reports” catalog for Param’s API modal.
 * Each target is one TrustView sync (`view`) writing into one Mongo store.
 * Enrollment raw tabs that share a source appear once (not per UI tab).
 *
 * Transactions / Biometric: require filled `currentshift` and always replace.
 * Training: multi-shift OK; stores per-centre summaries only (device_training).
 */

export const DEVICE_BULK_FETCH_TARGETS = [
  {
    id: 'devices',
    view: 'devices',
    label: 'Param',
    hint: 'Shift / Param rows',
    collection: 'device_param',
  },
  {
    id: 'stats-center',
    view: 'stats-center',
    label: 'Stats Center',
    hint: 'TrustView type centre',
    collection: 'device_stats_center',
  },
  {
    id: 'oprsummary',
    view: 'oprsummary',
    label: 'Oprsummary',
    hint: 'Operator summary (aggregated on read)',
    collection: 'device_oprsummary',
  },
  {
    id: 'sync-pending',
    view: 'sync-pending',
    label: 'Sync Pending',
    hint: 'Pending sync status',
    collection: 'device_sync_pending',
  },
  {
    id: 'data-download',
    view: 'data-download',
    label: 'Data Download',
    hint: 'Download history (aggregated on read)',
    collection: 'device_data_download',
  },
  {
    id: 'transactions',
    view: 'aadhaar-enrollments',
    label: 'Transactions',
    hint: 'Raw current-shift only (replace). Used by Aadhaar Enrollments + Failed Reason',
    collection: 'device_transactions',
    requireCurrentShift: true,
    forceReplace: true,
  },
  {
    id: 'biometric_enrollments',
    view: 'non-aadhaar-enrollments',
    label: 'Biometric enrollments',
    hint: 'Raw current-shift only (replace). Used by Non Aadhaar Enrollments',
    collection: 'device_biometric_enrollments',
    requireCurrentShift: true,
    forceReplace: true,
  },
  {
    id: 'training',
    view: 'training',
    label: 'Training',
    hint: 'Per Param shift → centre unique device/bio counts (summary only, replace)',
    collection: 'device_training',
    forceReplace: true,
  },
  {
    id: 'csr',
    view: 'csr',
    label: 'CSR',
    hint: 'CSR report rows',
    collection: 'device_csr',
  },
  {
    id: 'scan-but-not-enroll',
    view: 'scan-but-not-enroll',
    label: 'Scan but not Enroll',
    hint: 'Scan but not enroll report rows',
    collection: 'device_scan_but_not_enroll',
  },
  {
    id: 'modality-report',
    view: 'modality-report',
    label: 'Modality Report',
    hint: 'Modality report rows',
    collection: 'device_modality_report',
  },
  {
    id: 'modality-summary',
    view: 'modality-summary',
    label: 'Modality Summary',
    hint: 'Modality summary rows',
    collection: 'device_modality_summary',
  },
];

export const deviceBulkFetchTargetById = (id) =>
  DEVICE_BULK_FETCH_TARGETS.find((t) => t.id === String(id || '').trim()) || null;
