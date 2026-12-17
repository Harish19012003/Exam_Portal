import React from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { CenterCsrMatchingPage } from './CenterCsrMatchingPage';
import { DeviceMasterPage } from './DeviceMasterPage';
import { DeviceMasterReportPage } from './DeviceMasterReportPage';
import {
  DEFAULT_DEVICE_MASTER_VIEW,
  deviceMasterPath,
  deviceMasterViewMeta,
  isDeviceMasterViewKey,
} from './deviceMasterViews';

/** /device-master → Param. */
export const DeviceMasterIndexRedirect = () => (
  <Navigate to={deviceMasterPath(DEFAULT_DEVICE_MASTER_VIEW)} replace />
);

/**
 * Route element for /device-master/:subTab — mirrors exam /exams/:examId/:subTab.
 */
export const DeviceMasterSubRoute = () => {
  const { subTab } = useParams();
  if (!isDeviceMasterViewKey(subTab)) {
    return <Navigate to={deviceMasterPath(DEFAULT_DEVICE_MASTER_VIEW)} replace />;
  }
  // Remount on tab change so each table page shows its skeleton instead of stale chrome.
  if (subTab === DEFAULT_DEVICE_MASTER_VIEW) {
    return <DeviceMasterPage key={subTab} />;
  }
  if (subTab === 'center-csr-matching') {
    return <CenterCsrMatchingPage key={subTab} />;
  }
  return <DeviceMasterReportPage key={subTab} view={deviceMasterViewMeta(subTab)} />;
};
