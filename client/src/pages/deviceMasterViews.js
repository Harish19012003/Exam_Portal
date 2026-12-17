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
  },
  {
    tab: 'stats-center',
    label: 'Stats Center',
    icon: BarChart3,
    title: 'Stats Center',
  },
  {
    tab: 'oprsummary',
    label: 'Oprsummary',
    icon: ClipboardList,
    title: 'Oprsummary',
  },
  {
    tab: 'sync-pending',
    label: 'Sync Pending',
    icon: RefreshCw,
    title: 'Sync Pending',
  },
  {
    tab: 'data-download',
    label: 'Data Download',
    icon: CloudDownload,
    title: 'Data Download',
  },
  {
    tab: 'training',
    label: 'Training',
    icon: GraduationCap,
    title: 'Training',
  },
  {
    tab: 'non-aadhaar-enrollments',
    label: 'Non Aadhaar Enrollments',
    icon: UserPlus,
    title: 'Non Aadhaar Enrollments',
  },
  {
    tab: 'aadhaar-enrollments',
    label: 'Aadhaar Enrollments',
    icon: UserRoundCheck,
    title: 'Aadhaar Enrollments',
  },
  {
    tab: 'csr',
    label: 'CSR',
    icon: Users,
    title: 'CSR',
  },
  {
    tab: 'scan-but-not-enroll',
    label: 'Scan but not Enroll',
    icon: ScanLine,
    title: 'Scan but not Enroll',
  },
  {
    tab: 'center-csr-matching',
    label: 'Center-CSR-Matching',
    icon: Link2,
    title: 'Center-CSR-Matching',
  },
  {
    tab: 'modality-report',
    label: 'Modality Report',
    icon: FileBarChart2,
    title: 'Modality Report',
  },
  {
    tab: 'modality-summary',
    label: 'Modality Summary',
    icon: PieChart,
    title: 'Modality Summary',
  },
  {
    tab: 'aadhaar-failed-reason',
    label: 'Aadhaar Failed Reason',
    icon: AlertTriangle,
    title: 'Aadhaar Failed Reason',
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
