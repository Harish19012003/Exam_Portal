import {
  AlertTriangle,
  BarChart3,
  ClipboardList,
  CloudDownload,
  FileBarChart2,
  GraduationCap,
  Link2,
  PieChart,
  RefreshCw,
  ScanLine,
  Smartphone,
  UserPlus,
  UserRoundCheck,
  Users,
} from 'lucide-react';

/** Device Master sidebar pages (same idea as exam Center list / Exam Day). */
export const DEVICE_MASTER_VIEWS = [
  {
    tab: 'devices',
    label: 'Param',
    icon: Smartphone,
    title: 'Param',
    subtitle: 'Param (shift) rows for the selected bio exam.',
  },
  {
    tab: 'stats-center',
    label: 'Stats Center',
    icon: BarChart3,
    title: 'Stats Center',
    subtitle: 'Stats center data for the selected bio exam.',
  },
  {
    tab: 'oprsummary',
    label: 'Oprsummary',
    icon: ClipboardList,
    title: 'Oprsummary',
    subtitle:
      'Unique INV ID, Phone, and Device counts by Date, Shift, and Center (devices with enrollment > 0).',
  },
  {
    tab: 'sync-pending',
    label: 'Sync Pending',
    icon: RefreshCw,
    title: 'Sync Pending',
    subtitle: 'Date, Shift, Centre Code — Sync Pending Count (from pending_sync_status).',
  },
  {
    tab: 'data-download',
    label: 'Data Download',
    icon: CloudDownload,
    title: 'Data Download',
    subtitle:
      'Date from Download Time, Param Shift, Center Code — unique Device Count, Avg Battery, Avg Download Time.',
  },
  {
    tab: 'training',
    label: 'Training',
    icon: GraduationCap,
    title: 'Training',
    subtitle:
      'Param TS only · Aadhaar→transactions / Non Aadhaar→biometric — Centre unique Device / BioDevice counts + IDs.',
  },
  {
    tab: 'non-aadhaar-enrollments',
    label: 'Non Aadhaar Enrollments',
    icon: UserPlus,
    title: 'Non Aadhaar Enrollments',
    subtitle:
      'Date, Shift, Centre — unique Device / BioDevice counts and Photo Matched / Scanned Yes|No (current-shift replace).',
  },
  {
    tab: 'aadhaar-enrollments',
    label: 'Aadhaar Enrollments',
    icon: UserRoundCheck,
    title: 'Aadhaar Enrollments',
    subtitle: 'Current-shift raw transactions (device_transactions) — replace only.',
  },
  {
    tab: 'csr',
    label: 'CSR',
    icon: Users,
    title: 'CSR',
    subtitle: 'Date, Shift, Center Code — Count and Verified only.',
  },
  {
    tab: 'scan-but-not-enroll',
    label: 'Scan but not Enroll',
    icon: ScanLine,
    title: 'Scan but not Enroll',
    subtitle: 'Scan but not enroll rows for the selected bio exam.',
  },
  {
    tab: 'center-csr-matching',
    label: 'Center-CSR-Matching',
    icon: Link2,
    title: 'Center-CSR-Matching',
    subtitle: 'Center and CSR matching rows for the selected bio exam.',
  },
  {
    tab: 'modality-report',
    label: 'Modality Report',
    icon: FileBarChart2,
    title: 'Modality Report',
    subtitle: 'Modality report data for Device Master.',
  },
  {
    tab: 'modality-summary',
    label: 'Modality Summary',
    icon: PieChart,
    title: 'Modality Summary',
    subtitle: 'Modality summary for Device Master.',
  },
  {
    tab: 'aadhaar-failed-reason',
    label: 'Aadhaar Failed Reason',
    icon: AlertTriangle,
    title: 'Aadhaar Failed Reason',
    subtitle:
      'Unique failed Roll Nos by Reason × Modality from current-shift transactions (replace).',
  },
];

export const DEFAULT_DEVICE_MASTER_VIEW = 'devices';

export const isDeviceMasterViewKey = (tab) =>
  DEVICE_MASTER_VIEWS.some((v) => v.tab === String(tab || '').trim());

export const deviceMasterViewMeta = (tab) =>
  DEVICE_MASTER_VIEWS.find((v) => v.tab === String(tab || '').trim()) || DEVICE_MASTER_VIEWS[0];

export const deviceMasterPath = (tab = DEFAULT_DEVICE_MASTER_VIEW) => {
  const key = isDeviceMasterViewKey(tab) ? tab : DEFAULT_DEVICE_MASTER_VIEW;
  return `/device-master/${key}`;
};
