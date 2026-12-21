import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import {
  AADHAAR_FAILED_REASON_SUMMARY_FIELDS,
  CSR_SUMMARY_FIELDS,
  DATA_DOWNLOAD_SUMMARY_FIELDS,
  NON_AADHAAR_ENROLLMENT_SUMMARY_FIELDS,
  SCAN_BUT_NOT_ENROLL_FIELDS,
  SYNC_PENDING_SUMMARY_FIELDS,
  TRAINING_SUMMARY_FIELDS,
} from '@exam-view/shared';
import { apiClient } from '../api/client';
import { queryKeys } from '../api/queryKeys';
import { DEVICE_MASTER_VIEWS } from '../pages/deviceMasterViews';

/** Columns the report tab actually shows. Summary tabs do not use the preset field list. */
const FIXED_REPORT_FIELDS = {
  'sync-pending': SYNC_PENDING_SUMMARY_FIELDS,
  'data-download': DATA_DOWNLOAD_SUMMARY_FIELDS,
  training: TRAINING_SUMMARY_FIELDS,
  'non-aadhaar-enrollments': NON_AADHAAR_ENROLLMENT_SUMMARY_FIELDS,
  csr: CSR_SUMMARY_FIELDS,
  'scan-but-not-enroll': SCAN_BUT_NOT_ENROLL_FIELDS,
  'aadhaar-failed-reason': AADHAAR_FAILED_REASON_SUMMARY_FIELDS,
};

const FETCH_VIEWS = DEVICE_MASTER_VIEWS.map((view) => view.tab).filter(
  (tab) => tab !== 'devices' && tab !== 'center-csr-matching' && !FIXED_REPORT_FIELDS[tab],
);

const fetchTabFields = async (view) => {
  const res = await apiClient.get(`/devices/tabs/${encodeURIComponent(view)}/fields`);
  const data = res.data?.data || res.data || {};
  return Array.isArray(data.fields) ? data.fields : [];
};

const cloneFields = (fields) => (Array.isArray(fields) ? fields : []).map((field) => ({ ...field }));

/** Live Device Master report tabs for field import, including Scan but not Enroll. */
export const useDeviceReportImportSources = ({ enabled = true, excludeView = '' } = {}) => {
  const queries = useQueries({
    queries: FETCH_VIEWS.map((view) => ({
      queryKey: queryKeys.deviceTabs.fields(view),
      queryFn: () => fetchTabFields(view),
      enabled: Boolean(enabled),
    })),
  });
  const fetchedSig = queries.map((query) => `${query.status}:${query.dataUpdatedAt}`).join('|');

  return useMemo(() => {
    if (!enabled) return [];
    const fetched = new Map(FETCH_VIEWS.map((view, index) => [view, queries[index]?.data]));
    return DEVICE_MASTER_VIEWS.filter(
      (view) =>
        view.tab !== 'devices' &&
        view.tab !== 'center-csr-matching' &&
        view.tab !== String(excludeView || ''),
    )
      .map((view) => {
        const fields = cloneFields(FIXED_REPORT_FIELDS[view.tab] || fetched.get(view.tab) || []);
        return {
          id: `live:${view.tab}`,
          name: `${view.label} (live)`,
          view: view.tab,
          fields,
          fieldCount: fields.length,
        };
      })
      .filter((source) => source.fields.length > 0);
    // queries is read through fetchedSig so a finished field load rebuilds the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, excludeView, fetchedSig]);
};
