import {
  BarChart3,
  BookUser,
  CalendarDays,
  ClipboardList,
  CloudDownload,
  Database,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Link2,
  ListOrdered,
  Map,
  MapPin,
  MapPinned,
  Monitor,
  Package,
  PhoneCall,
  RefreshCw,
  ScanLine,
  Settings,
  Smartphone,
  TableProperties,
  Users,
  UsersRound,
} from 'lucide-react';
import { DEVICE_MASTER_VIEWS, EXAM_VIEW_TABLES, examViewTableId } from '@exam-view/shared';

const EXAM_TAB_META = {
  'center-list': { icon: MapPin, hint: 'Centers of each exam, opened with Explore.' },
  'bio-address': { icon: BookUser, hint: 'Bio Address sheet for the open exam.' },
  'op-guard-list': { icon: UsersRound, hint: 'Operator and guard list for the open exam.' },
  'mock-day': { icon: ClipboardList, hint: 'Mock Day sheet for the open exam.' },
  'tv-data': { icon: Monitor, hint: 'TV Data sheet for Bio-Metric exams.' },
  'operator-guard-calling': { icon: PhoneCall, hint: 'Calling rows expanded from Center list.' },
  'exam-day': { icon: CalendarDays, hint: 'Exam Day view of each center and date.' },
  'map-view': { icon: Map, hint: 'Map of centers for the open exam.' },
};

const DEVICE_TAB_ICONS = {
  devices: Smartphone,
  'stats-center': BarChart3,
  oprsummary: ClipboardList,
  'sync-pending': RefreshCw,
  'data-download': CloudDownload,
  training: GraduationCap,
  'non-aadhaar-enrollments': Users,
  'aadhaar-enrollments': Users,
  csr: Users,
  'scan-but-not-enroll': ScanLine,
  'center-csr-matching': Link2,
  'modality-report': ClipboardList,
  'modality-summary': BarChart3,
  'aadhaar-failed-reason': ClipboardList,
};

const tableItem = ({ id, label, page, icon, hint, depth = 0, alsoPage = null }) => ({
  id,
  kind: 'area',
  page,
  label,
  description: hint || '',
  icon,
  depth,
  alsoPage,
  tables: [{ id, label, hint }],
});

const pageItem = ({ id, label, description, icon }) => ({
  id,
  kind: 'page',
  page: id,
  label,
  description,
  icon,
  depth: 0,
});

const deviceTableId = (tab) => {
  if (tab === 'devices') return 'devices';
  if (tab === 'center-csr-matching') return 'center_csr_matching';
  const view = DEVICE_MASTER_VIEWS.find((item) => item.key === tab);
  return view?.collection?.startsWith('device_') ? view.collection : `device_${tab.replace(/-/g, '_')}`;
};

const examTabs = Object.keys(EXAM_VIEW_TABLES).map((view) => {
  const meta = EXAM_TAB_META[view] || { icon: FileText };
  const label = {
    'center-list': 'Center list',
    'bio-address': 'Bio Address',
    'op-guard-list': 'Op/Guard List',
    'mock-day': 'Mock Day',
    'tv-data': 'TV Data',
    'operator-guard-calling': 'Op/Guard Calling',
    'exam-day': 'Exam Day',
    'map-view': 'Map view',
  }[view];
  return tableItem({
    id: examViewTableId(view),
    label,
    page: 'exams',
    icon: meta.icon,
    hint: meta.hint,
    depth: 1,
    alsoPage: view === 'exam-day' ? 'exam_day' : null,
  });
});

const DEVICE_TAB_ORDER = [
  'devices',
  'center-csr-matching',
  ...DEVICE_MASTER_VIEWS.map((view) => view.key).filter((key) => key !== 'devices' && key !== 'center-csr-matching'),
];

const deviceTabs = DEVICE_TAB_ORDER.map((key) => DEVICE_MASTER_VIEWS.find((view) => view.key === key)).filter(Boolean).map((view) =>
  tableItem({
    id: deviceTableId(view.key),
    label: view.label,
    page: 'device_master',
    icon: DEVICE_TAB_ICONS[view.key] || Smartphone,
    hint: `${view.label} in Device Master.`,
    depth: 1,
  }),
);

/** Sidebar order: every page and tab a group can be given. */
export const PERMISSION_PAGES = [
  pageItem({ id: 'dashboard', label: 'Dashboard', description: 'Home page with summaries.', icon: LayoutDashboard }),
  tableItem({
    id: 'exams',
    label: 'Exams',
    page: 'exams',
    icon: GraduationCap,
    hint: 'The exam list.',
  }),
  ...examTabs,
  pageItem({
    id: 'device_master',
    label: 'Device Master',
    description: 'Opens the Device Master section.',
    icon: Smartphone,
  }),
  ...deviceTabs,
  tableItem({ id: 'vendors', label: 'Vendor Data', page: 'vendors', icon: Database, hint: 'Vendor and supplier records.' }),
  tableItem({ id: 'consignees', label: 'Consignee DB', page: 'consignees', icon: Package, hint: 'Consignee and delivery records.' }),
  tableItem({ id: 'seq_views', label: 'SeqView', page: 'seq_view', icon: ListOrdered, hint: 'SeqView records synced from the external API.' }),
  tableItem({ id: 'locations', label: 'Location DB', page: 'locations', icon: MapPinned, hint: 'Center location master records.' }),
  pageItem({ id: 'tables', label: 'Dynamic Table', description: 'The dynamic table playground.', icon: TableProperties }),
  pageItem({ id: 'settings', label: 'Settings', description: 'Config lists and the exam table settings tab.', icon: Settings }),
  pageItem({ id: 'users', label: 'User Management', description: 'See and edit users (roles stay Super Admin only).', icon: Users }),
];

export const EXAM_TAB_IDS = Object.values(EXAM_VIEW_TABLES).filter((id) => id !== 'exam_rows');

export const setHasExamTab = (set) => EXAM_TAB_IDS.some((id) => set?.tables?.[id]);

/** Older saved groups only stored Center list. Show those tabs with the same checks until one is edited. */
export const tableEntry = (set, tableId) => {
  if (set?.tables?.[tableId]) return set.tables[tableId];
  if (EXAM_TAB_IDS.includes(tableId) && !setHasExamTab(set)) return set?.tables?.exam_rows || {};
  return {};
};

export const tableActions = (set, tableId) => tableEntry(set, tableId).actions || {};

export const materializeExamTabs = (next) => {
  if (setHasExamTab(next) || !next.tables?.exam_rows) return next;
  const base = next.tables.exam_rows;
  EXAM_TAB_IDS.forEach((id) => {
    next.tables[id] = {
      actions: { ...(base.actions || {}) },
      columns: { ...(base.columns || {}) },
      rows: { rules: [...(base.rows?.rules || [])] },
    };
  });
  return next;
};
