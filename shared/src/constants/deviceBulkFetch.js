/**
 * Central “Fetch reports” catalog for Param’s API modal.
 * Primary label = TrustView `type` (fetch type); tab/collection explain where it lands.
 *
 * Transactions / Biometric: require filled `currentshift` and always replace.
 * Training: Param TS only; type from Param exam Aadhaar / Non Aadhaar.
 */

export const DEVICE_BULK_FETCH_TARGETS = [
  {
    id: 'devices',
    view: 'devices',
    fetchType: '',
    tabLabel: 'Param',
    label: 'Param',
    hint: 'Shift list via CSV Import (Shift type, shift_code, date, indicate)',
    collection: 'device_param',
  },
  {
    id: 'stats-center',
    view: 'stats-center',
    fetchType: 'centre',
    tabLabel: 'Stats Center',
    label: 'centre',
    hint: 'ES Param shifts · Stats Center',
    collection: 'device_stats_center',
  },
  {
    id: 'oprsummary',
    view: 'oprsummary',
    fetchType: 'operator_details',
    tabLabel: 'Oprsummary',
    label: 'operator_details',
    hint: 'Oprsummary (aggregated on read)',
    collection: 'device_oprsummary',
  },
  {
    id: 'sync-pending',
    view: 'sync-pending',
    fetchType: 'pending_sync_status',
    tabLabel: 'Sync Pending',
    label: 'pending_sync_status',
    hint: 'ES · Date + Shift + Centre Sync Pending Count',
    collection: 'device_sync_pending',
  },
  {
    id: 'data-download',
    view: 'data-download',
    fetchType: 'datadownload',
    tabLabel: 'Data Download',
    label: 'datadownload',
    hint: 'Data Download (aggregated on read)',
    collection: 'device_data_download',
  },
  {
    id: 'transactions',
    view: 'aadhaar-enrollments',
    fetchType: 'transactions',
    tabLabel: 'Aadhaar Enrollments / Failed Reason',
    label: 'transactions',
    hint: 'Current-shift only (replace) → device_transactions',
    collection: 'device_transactions',
    requireCurrentShift: true,
    forceReplace: true,
  },
  {
    id: 'biometric_enrollments',
    view: 'non-aadhaar-enrollments',
    fetchType: 'biometric_enrollments',
    tabLabel: 'Non Aadhaar Enrollments',
    label: 'biometric_enrollments',
    hint: 'Current-shift only (replace) → device_biometric_enrollments',
    collection: 'device_biometric_enrollments',
    requireCurrentShift: true,
    forceReplace: true,
  },
  {
    id: 'training',
    view: 'training',
    fetchType: 'transactions | biometric_enrollments',
    tabLabel: 'Training',
    label: 'training',
    hint: 'TS only · type from Param Aadhaar / Non Aadhaar (replace)',
    collection: 'device_training',
    forceReplace: true,
  },
  {
    id: 'csr',
    view: 'csr',
    fetchType: 'csr',
    tabLabel: 'CSR',
    label: 'csr',
    hint: 'Date + Shift + Center Count and Verified',
    collection: 'device_csr',
  },
  {
    id: 'scan-but-not-enroll',
    view: 'scan-but-not-enroll',
    fetchType: 'biometric_enrollments',
    tabLabel: 'Scan but not Enroll',
    label: 'biometric_enrollments',
    hint: 'Compare S1 and S2 shift ids · missing rolls by Center Code',
    collection: 'device_scan_but_not_enroll',
    forceReplace: true,
  },
  {
    id: 'modality-report',
    view: 'modality-report',
    fetchType: '',
    tabLabel: 'Modality Report',
    label: 'Modality Report',
    hint: 'Set TrustView type on the tab if needed',
    collection: 'device_modality_report',
  },
  {
    id: 'modality-summary',
    view: 'modality-summary',
    fetchType: '',
    tabLabel: 'Modality Summary',
    label: 'Modality Summary',
    hint: 'Set TrustView type on the tab if needed',
    collection: 'device_modality_summary',
  },
];

/** Primary line in Fetch reports: TrustView type, else tab name. */
export const deviceBulkFetchTitle = (target) => {
  const type = String(target?.fetchType || '').trim();
  if (type) return type;
  return String(target?.tabLabel || target?.label || target?.id || '').trim() || 'Report';
};

/** Secondary line: tab destination (+ short hint). */
export const deviceBulkFetchSubtitle = (target) => {
  const tab = String(target?.tabLabel || '').trim();
  const hint = String(target?.hint || '').trim();
  if (tab && hint) return `${tab} — ${hint}`;
  return tab || hint || '';
};

export const deviceBulkFetchTargetById = (id) =>
  DEVICE_BULK_FETCH_TARGETS.find((t) => t.id === String(id || '').trim()) || null;
