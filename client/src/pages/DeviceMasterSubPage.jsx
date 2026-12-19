import React from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { deviceMasterTableId } from '@exam-view/shared';
import { useAccess } from '../hooks/useAccess';
import { CenterCsrMatchingPage } from './CenterCsrMatchingPage';
import { DeviceMasterPage } from './DeviceMasterPage';
import { DeviceMasterReportPage } from './DeviceMasterReportPage';
import {
  DEFAULT_DEVICE_MASTER_VIEW,
  DEVICE_MASTER_VIEWS,
  deviceMasterPath,
  deviceMasterViewMeta,
  isDeviceMasterViewKey,
} from './deviceMasterViews';

const deviceTabTableId = (tab) => {
  if (tab === 'devices') return 'devices';
  if (tab === 'center-csr-matching') return 'center_csr_matching';
  return deviceMasterTableId(tab);
};

const canOpenDeviceTab = (can, tab) => can(deviceTabTableId(tab), 'view') || can('devices', 'configure');

const firstAllowedDeviceTab = (can) =>
  DEVICE_MASTER_VIEWS.find((view) => canOpenDeviceTab(can, view.tab))?.tab || null;

/** /device-master → the first Device Master tab this user can open. */
export const DeviceMasterIndexRedirect = () => {
  const { ready, can } = useAccess();
  if (!ready) return null;
  const tab = firstAllowedDeviceTab(can) || DEFAULT_DEVICE_MASTER_VIEW;
  return <Navigate to={deviceMasterPath(tab)} replace />;
};

/**
 * Route element for /device-master/:subTab — mirrors exam /exams/:examId/:subTab.
 */
export const DeviceMasterSubRoute = () => {
  const { subTab } = useParams();
  const { ready, can } = useAccess();
  if (!isDeviceMasterViewKey(subTab)) {
    return <Navigate to={deviceMasterPath(DEFAULT_DEVICE_MASTER_VIEW)} replace />;
  }
  if (ready && !canOpenDeviceTab(can, subTab)) {
    const fallback = firstAllowedDeviceTab(can);
    return <Navigate to={fallback ? deviceMasterPath(fallback) : '/dashboard'} replace />;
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
