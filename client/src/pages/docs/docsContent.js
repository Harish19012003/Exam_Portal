import {
  BookUser,
  Building2,
  Bug,
  CalendarClock,
  ClipboardList,
  CircleHelp,
  Database,
  FileText,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Mail,
  Map as MapIcon,
  MapPin,
  MapPinned,
  Package,
  PhoneCall,
  Rows3,
  ScrollText,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Table2,
  TableProperties,
  User,
  Users,
  UsersRound,
} from 'lucide-react';
import { EXAM_VIEWS } from '@exam-view/shared';
import { DEVICE_MASTER_VIEWS } from '../deviceMasterViews';

/**
 * Documentation content. Pure data (no React) so it is easy to keep in sync with the app.
 * Each flow: { id, category, icon, title, summary, steps?, notes?, chips?, link? }
 * `link.page` is an access page id (see ACCESS_PAGES) — the link is hidden if the user lacks it.
 */

export const DOCS_CATEGORIES = [
  { id: 'start', label: 'Getting started', icon: LayoutDashboard },
  { id: 'exams', label: 'Exams', icon: FileText },
  { id: 'columns', label: 'Columns & presets', icon: SlidersHorizontal },
  { id: 'data', label: 'Master data', icon: Database },
  { id: 'admin', label: 'Settings & admin', icon: ShieldCheck },
];

/** The big picture: how an exam is set up, left to right. `flow` is the card to jump to. */
export const DOCS_OVERVIEW = [
  { flow: 'field-presets', icon: SlidersHorizontal, title: 'Field presets', text: 'Choose the columns each tab starts with.' },
  { flow: 'exams', icon: FileText, title: 'Exam', text: 'Create or open an exam.' },
  { flow: 'center-list', icon: MapPin, title: 'Center list', text: 'Import centers: the shared rows.' },
  { flow: 'mock-day', icon: ClipboardList, title: 'Exam tabs', text: 'Mock Day, Bio Address, Op/Guard List.' },
  { flow: 'calling', icon: PhoneCall, title: 'Calling & Exam Day', text: 'Calling gets its own rows; Exam Day expands by date.' },
];

const EXAM_TAB_ICONS = {
  'center-list': MapPin,
  'bio-address': BookUser,
  'op-guard-list': UsersRound,
  'mock-day': ClipboardList,
  'operator-guard-calling': PhoneCall,
  'exam-day': CalendarClock,
  'map-view': MapIcon,
};

const examTabChips = EXAM_VIEWS.map((v) => ({ label: v.label, icon: EXAM_TAB_ICONS[v.key] || FileText }));
const deviceTabChips = DEVICE_MASTER_VIEWS.map((v) => ({ label: v.label, icon: v.icon }));

export const DOCS_FLOWS = [
  /* ---------------------------------------------------------------- Getting started */
  {
    id: 'dashboard',
    category: 'start',
    icon: LayoutDashboard,
    title: 'Dashboard',
    summary: 'Your landing page after signing in. It has no widgets yet, so use the sidebar to open the area you need.',
    link: { to: '/dashboard', label: 'Open Dashboard', page: 'dashboard' },
  },
  {
    id: 'profile',
    category: 'start',
    icon: User,
    title: 'Profile & security',
    summary: 'Manage your personal details, password and access rights.',
    steps: ['Click your name at the bottom of the sidebar.', 'Update your details or password, then save.'],
    link: { to: '/profile', label: 'Open Profile' },
  },
  {
    id: 'access',
    category: 'start',
    icon: ShieldCheck,
    title: 'Sidebar & access',
    summary: 'The sidebar only lists pages your groups allow. Inside an exam it also lists that exam\'s tabs.',
    notes: [
      'If a page says "No access", ask a Super Admin to add it to one of your groups.',
      'On a wide screen the sidebar collapses to icons. Hover it to see the bug, help, documentation and theme buttons.',
    ],
  },
  {
    id: 'help',
    category: 'start',
    icon: CircleHelp,
    title: 'Help & support',
    summary: 'The ? icon opens the support contacts, quick links and FAQs your admin has set up.',
    steps: ['Click the ? icon at the bottom of the sidebar.', 'Use Email, Phone or WhatsApp, or search the FAQs.'],
    notes: ['The window also has shortcuts to report a bug or request a feature.'],
  },
  {
    id: 'feedback',
    category: 'start',
    icon: Bug,
    title: 'Report a bug or request a feature',
    summary: 'Tell the team what is broken or what you need, straight from the app.',
    steps: [
      'Click the bug icon at the bottom of the sidebar (or open Help and choose Report a bug).',
      'Pick Bug or Feature, describe it and set how important it is.',
      'Send it. Admins set a status and reply, and you are notified.',
    ],
    notes: ['Your sent reports are listed under My reports in the same window.'],
  },

  /* ---------------------------------------------------------------- Exams */
  {
    id: 'exams',
    category: 'exams',
    icon: FileText,
    title: 'Exams',
    summary: 'Open an exam from Exam management. While it is open, the sidebar lists its tabs.',
    steps: ['Open Exams and choose an exam.', 'Pick a tab from the sidebar.'],
    chips: examTabChips,
    notes: ['Exams can be linked to each other with the Link exams button.'],
    link: { to: '/exams', label: 'Open Exams', page: 'exams' },
  },
  {
    id: 'center-list',
    category: 'exams',
    icon: MapPin,
    title: 'Center list',
    summary: 'The exam\'s shared spreadsheet of centers. Rows come from an import file and keep the file order.',
    notes: [
      'Columns come from the service’s Center list preset when the exam is created.',
      'Other tabs read these same rows. Only Op/Guard Calling keeps rows of its own.',
      'Exam dates and shifts (Date shifts) are set here and drive Exam Day and Op/Guard Calling.',
    ],
  },
  {
    id: 'bio-address',
    category: 'exams',
    icon: BookUser,
    title: 'Bio Address',
    summary: 'An address sheet for the exam. It has no exam-date picker.',
  },
  {
    id: 'op-guard-list',
    category: 'exams',
    icon: UsersRound,
    title: 'Op/Guard List',
    summary: 'The exam\'s Op/Guard List tab. Like every tab, it shows the columns set for it by its field preset.',
  },
  {
    id: 'mock-day',
    category: 'exams',
    icon: ClipboardList,
    title: 'Mock Day',
    summary: 'Shows the same center rows as the Center list, with the columns set for Mock Day.',
    notes: [
      'Same shared rows as Center list (exam_rows). A combined column can join Center list keys without adding those columns to Mock Day.',
    ],
  },
  {
    id: 'calling',
    category: 'exams',
    icon: PhoneCall,
    title: 'Op/Guard Calling',
    summary: 'Keeps its own rows, generated from the Center list.',
    steps: [
      'Create the exam — matching Calling columns load from the service preset.',
      'Set the exam dates under Date shifts on the Center list.',
      'Sync from the Center list to create or refresh the calling rows.',
    ],
    notes: ['Category expand also needs the calling label categories (Male, Female, Baggage...) set on the Calling preset.'],
  },
  {
    id: 'exam-day',
    category: 'exams',
    icon: CalendarClock,
    title: 'Exam Day',
    summary: 'A live view that expands the Center list into one row per center and exam date. It is not a separate set of rows.',
    link: { to: '/exam-day', label: 'Open Exam Day', page: 'exam_day' },
  },
  {
    id: 'map-view',
    category: 'exams',
    icon: MapIcon,
    title: 'Map view',
    summary: 'A geographic map surface for the open exam.',
  },

  /* ---------------------------------------------------------------- Columns & presets */
  {
    id: 'field-presets',
    category: 'columns',
    icon: SlidersHorizontal,
    title: 'Field presets',
    summary: 'A preset is the set of columns a tab starts with, for one service and one tab (for example Bio-Metric, Mock Day).',
    steps: [
      'Open Settings, then Config, then Field presets.',
      'Open a preset, or create one for a service and a tab.',
      'Change its columns with Bulk add or the field list.',
      'Click Save changes at the bottom.',
    ],
    notes: [
      'A preset also stores the tab features and the table layout (column order, visibility, widths) new exam lists start with.',
      'When you create an exam, every matching service+tab preset is applied automatically.',
    ],
    link: { to: '/settings?tab=config', label: 'Open Config', page: 'settings' },
  },
  {
    id: 'bulk-add',
    category: 'columns',
    icon: Table2,
    title: 'Bulk add / edit fields',
    summary: 'Edit many columns in one grid: label, key, type, validation and options.',
    steps: [
      'Open Bulk add from a preset, an exam tab or a master-data page.',
      'Edit rows one by one, or paste rows in.',
      'Fix any highlighted cells.',
      'Click Save (the button shows how many changes).',
    ],
    notes: [
      'Use Import from preset or Import from tab to copy columns instead of typing them.',
      'Saving writes to the database. The browser only keeps an unsaved draft.',
    ],
  },
  {
    id: 'import-columns',
    category: 'columns',
    icon: Sparkles,
    title: 'Import columns',
    summary: 'Copy columns from another preset (in the preset editor) or from another tab (on an exam) instead of recreating them.',
    steps: [
      'Open Bulk add and click Import from preset (or Import from tab on an exam).',
      'Pick the source and tick the columns.',
      'Add them, then Save.',
    ],
    notes: [
      'Imported columns carry a source badge, for example BCL for Bio Center List.',
      'Unique import and Combine into one column are options in the same dialog.',
    ],
  },
  {
    id: 'combined',
    category: 'columns',
    icon: Layers,
    title: 'Combined column',
    summary: 'Joins two or more columns into one read-only column, for example Center Name plus Center Address.',
    steps: [
      'In the preset editor, open Bulk add and click Import from preset.',
      'Choose the source and tick two or more columns.',
      'Turn on Combine into one column, then name it, pick a separator and set the join order.',
      'Click Add combined column, then Save.',
      'To change it later, click its Combined cell in Bulk add and edit the name, columns, order or join symbol.',
    ],
    notes: [
      'Importing adds only the combined column. On shared pages (Mock Day, Op/Guard List, Exam Day, Bio Address) the parts can stay on Center list — same exam_rows values — without adding support columns to that tab.',
      'Op/Guard Calling keeps its own rows: combined parts must be columns on that page.',
      'Empty parts are skipped when the value is shown.',
      'Editing a combined column is available in the preset editor.',
    ],
  },
  {
    id: 'summary-lookup',
    category: 'columns',
    icon: Rows3,
    title: 'Summary & lookup columns',
    summary: 'Summary joins matching rows from a source page into one read-only cell. Lookup (Center-CSR-Matching only) reads a value from another Device Master tab by business key.',
    notes: ['Open them from the Type cell in Bulk add, or use Summary column in the Bulk add toolbar.'],
  },
  {
    id: 'config-lists',
    category: 'columns',
    icon: ScrollText,
    title: 'Dropdown lists (Config)',
    summary: 'Create dropdown lists and other generic settings used across the portal. A column can use a Config list as its options.',
    link: { to: '/settings?tab=config', label: 'Open Config', page: 'settings' },
  },

  /* ---------------------------------------------------------------- Master data */
  {
    id: 'device-master',
    category: 'data',
    icon: Smartphone,
    title: 'Device Master',
    summary: 'Device data in tabs. Param and Center-CSR-Matching stay pinned in the sidebar; the other tabs sit under Reports.',
    chips: deviceTabChips,
    notes: ['Admins can add columns with Bulk add on each tab.'],
    link: { to: '/device-master', label: 'Open Device Master', page: 'device_master' },
  },
  {
    id: 'vendors',
    category: 'data',
    icon: Database,
    title: 'Vendor Data',
    summary: 'Manage and update vendor details and supplier records.',
    notes: ['Admins see a Field builder button to add your own columns.'],
    link: { to: '/vendors', label: 'Open Vendor Data', page: 'vendors' },
  },
  {
    id: 'consignees',
    category: 'data',
    icon: Package,
    title: 'Consignee DB',
    summary: 'Manage and update consignee details and delivery records.',
    notes: ['Admins see a Field builder button to add your own columns.'],
    link: { to: '/consignees', label: 'Open Consignee DB', page: 'consignees' },
  },
  {
    id: 'seq-view',
    category: 'data',
    icon: ShieldCheck,
    title: 'SeqView',
    summary: 'Manage and update SeqView records.',
    notes: ['Admins see a Field builder button to add your own columns.'],
    link: { to: '/seq-view', label: 'Open SeqView', page: 'seq_view' },
  },
  {
    id: 'locations',
    category: 'data',
    icon: MapPinned,
    title: 'Location DB',
    summary: 'Manage center location master records.',
    notes: ['center_code, state, city_name, center_name and center_address are fixed columns and cannot be removed.'],
    link: { to: '/locations', label: 'Open Location DB', page: 'locations' },
  },
  {
    id: 'tables',
    category: 'data',
    icon: TableProperties,
    title: 'Dynamic Table',
    summary: 'A flexible data surface with Table, List, Card, Kanban, Tree and Calendar views.',
    link: { to: '/tables', label: 'Open Dynamic Table', page: 'tables' },
  },

  /* ---------------------------------------------------------------- Settings & admin */
  {
    id: 'users',
    category: 'admin',
    icon: Users,
    title: 'User management',
    summary: 'Manage portal accounts, assign role-based access, set granular permissions and bulk import users.',
    link: { to: '/settings?tab=users', label: 'Open User Management', page: 'users' },
  },
  {
    id: 'templates',
    category: 'admin',
    icon: Mail,
    title: 'Message templates',
    summary: 'Email and notification templates for OTPs, exams and alerts.',
    link: { to: '/settings?tab=templates', label: 'Open Message Templates' },
  },
  {
    id: 'platform',
    category: 'admin',
    icon: Building2,
    title: 'Platform settings',
    summary: 'Portal name, support contact, default timezone for new users, and a maintenance banner shown to everyone.',
    link: { to: '/settings?tab=platform', label: 'Open Platform Settings', page: 'settings' },
  },
  {
    id: 'support-settings',
    category: 'admin',
    icon: LifeBuoy,
    title: 'Support settings',
    summary: 'Controls what the Help window shows: support email, phone, WhatsApp, hours, quick links and FAQs.',
    link: { to: '/settings?tab=support', label: 'Open Support', page: 'settings' },
  },
  {
    id: 'feedback-admin',
    category: 'admin',
    icon: Bug,
    title: 'Bugs & features inbox',
    summary: 'Review bug reports and feature requests. Set a status and priority and reply; the reporter is notified.',
    link: { to: '/settings?tab=feedback', label: 'Open Bugs & Features', page: 'settings' },
  },
];
