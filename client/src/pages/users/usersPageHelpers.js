/**
 * usersPageHelpers.js
 * Pure constants and builder functions for UsersPage.
 * No React / JSX — safe to import in non-JSX contexts.
 */
import {
  Users,
  Shield,
  GraduationCap,
  Database,
  ListOrdered,
  Settings,
  ShieldCheck,
} from 'lucide-react';

// ── Timezone list ─────────────────────────────────────────────────────────────
export const TIMEZONES = [
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST, +05:30)' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT, -05:00)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT, -08:00)' },
  { value: 'America/Chicago', label: 'America/Chicago (CST/CDT, -06:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST, +00:00)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (CET/CEST, +01:00)' },
  { value: 'Europe/Berlin', label: 'Europe/Berlin (CET/CEST, +01:00)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST, +04:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT, +08:00)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST, +09:00)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT, +10:00)' },
];

// ── Select option lists ───────────────────────────────────────────────────────
export const ROLE_SELECT_OPTIONS = [
  { value: 'super_admin', label: 'Super Admin' },
  { value: 'global_admin', label: 'Global Admin' },
  { value: 'admin', label: 'Admin' },
  { value: 'user', label: 'Standard User' },
];

export const STATUS_SELECT_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'suspended', label: 'Suspended' },
];

// ── Display label maps ────────────────────────────────────────────────────────
export const ROLE_LABELS = {
  super_admin: 'Super Admin',
  global_admin: 'Global Admin',
  admin: 'Admin',
  user: 'User',
};

export const STATUS_LABELS = {
  active: 'Active',
  inactive: 'Inactive',
  suspended: 'Suspended',
};

// ── Dynamic Table column definitions ─────────────────────────────────────────
/**
 * Base column set.
 * The composite "User" column shows avatar, name, email, phone and the Primary
 * tag; its source fields stay hidden so DynamicTable doesn't double-render them.
 */
export const USER_COLUMNS = [
  {
    key: 'user', label: 'User', dataType: 'composite', order: 1, visible: true, width: 300, filterable: true,
    composedOf: [
      { field: 'avatar', role: 'avatar' },
      { field: 'full_name', role: 'primary' },
      { field: 'email', role: 'secondary' },
      { field: 'primary_tag', role: 'badge' },
      { field: 'phone_number', role: 'tertiary' },
    ],
  },
  // editable: true → available in Mass Edit (inline cell edit stays off via enableCellEditing: false)
  { key: 'role', label: 'Role', dataType: 'dropdown', options: Object.values(ROLE_LABELS), order: 2, visible: true, width: 150, editable: true, filterable: true, sortable: true },
  { key: 'user_code', label: 'User Code', dataType: 'text', order: 3.5, visible: true, width: 120, editable: true, filterable: true, sortable: true },
  { key: 'status', label: 'Status', dataType: 'status', options: Object.values(STATUS_LABELS), order: 4, visible: true, width: 130, editable: true, filterable: true, sortable: true },
  { key: 'two_fa', label: '2FA Security', dataType: 'status', options: ['2FA ON', '2FA OFF'], order: 5, visible: true, width: 140, editable: false, filterable: true, sortable: true },
  { key: 'timezone', label: 'Timezone', dataType: 'dropdown', options: TIMEZONES.map((t) => t.value), order: 6, visible: true, width: 170, editable: true, filterable: true, sortable: true },
  { key: 'last_active_at', label: 'Last Activity', dataType: 'datetime', order: 7, visible: true, width: 200, editable: false, filterable: true, sortable: true },
  { key: 'avatar', label: 'Avatar', dataType: 'image', order: 8, visible: false, width: 60, editable: false },
  { key: 'full_name', label: 'Name', dataType: 'text', order: 9, visible: false, width: 180, editable: false, filterable: true, sortable: true },
  { key: 'email', label: 'Email', dataType: 'email', order: 10, visible: false, width: 220, editable: false, filterable: true, sortable: true },
  { key: 'phone_number', label: 'Phone', dataType: 'text', order: 11, visible: false, width: 150, editable: true, filterable: true, sortable: true },
  { key: 'primary_tag', label: 'Primary Tag', dataType: 'text', order: 12, visible: false, width: 110, editable: false },
];

/**
 * Columns for the Bulk Import modal — must be `editable: true` so
 * ImportDataModal includes them in its editable preview.
 */
export const buildUserImportColumns = (tags = []) => [
  { key: 'first_name', label: 'First Name', dataType: 'text', order: 1, visible: true, width: 140, editable: true, required: true },
  { key: 'last_name', label: 'Last Name', dataType: 'text', order: 2, visible: true, width: 140, editable: true },
  { key: 'email', label: 'Email', dataType: 'email', order: 3, visible: true, width: 220, editable: true, required: true },
  { key: 'user_code', label: 'User Code', dataType: 'text', order: 4, visible: true, width: 130, editable: true },
  { key: 'phone_number', label: 'Phone Number', dataType: 'text', order: 5, visible: true, width: 150, editable: true },
  {
    key: 'tags',
    label: 'Tags',
    dataType: 'tags',
    options: tags.map((t) => t.name),
    optionColors: Object.fromEntries(tags.map((t) => [t.name, t.color])),
    order: 6,
    visible: true,
    width: 200,
    editable: true,
  },
  { key: 'role', label: 'Role', dataType: 'dropdown', options: ['user', 'admin', 'global_admin', 'super_admin'], order: 7, visible: true, width: 140, editable: true },
  { key: 'status', label: 'Status', dataType: 'dropdown', options: ['active', 'inactive', 'suspended'], order: 8, visible: true, width: 120, editable: true },
  { key: 'timezone', label: 'Timezone', dataType: 'text', order: 9, visible: true, width: 160, editable: true },
  { key: 'password', label: 'Password', dataType: 'text', order: 10, visible: true, width: 140, editable: true },
];

/**
 * Full column set for the main table. The Tags column is built from the current
 * tag list so filter options and chip colours stay in step with the tag store.
 */
export const buildUserColumns = (tags, groups = []) => [
  ...USER_COLUMNS,
  {
    key: 'tags',
    label: 'Tags',
    dataType: 'tags',
    options: tags.map((t) => t.name),
    optionColors: Object.fromEntries(tags.map((t) => [t.name, t.color])),
    order: 3,
    visible: true,
    width: 240,
    editable: true,
    filterable: true,
    sortable: false,
  },
  {
    key: 'groups',
    label: 'Groups',
    dataType: 'tags',
    options: groups.map((g) => g.name).filter(Boolean),
    order: 3.2,
    visible: true,
    width: 220,
    editable: false,
    filterable: true,
    sortable: false,
  },
];

/** Map Mass Edit display labels back to API role / status keys. */
export const ROLE_VALUE_FROM_LABEL = Object.fromEntries(
  Object.entries(ROLE_LABELS).map(([value, label]) => [label, value]),
);
export const STATUS_VALUE_FROM_LABEL = Object.fromEntries(
  Object.entries(STATUS_LABELS).map(([value, label]) => [label, value]),
);

// ── Feature Builder defaults ──────────────────────────────────────────────────
/** What the table shows until an admin changes it in the Feature Builder. */
export const USER_TABLE_DEFAULTS = {
  enableSearch: true,
  enableRefresh: true,
  enableExport: true,
  enableImport: true,
  enableFullScreen: true,
  enableDensity: true,
  enableSettings: true,
  enableQuickFilters: false,
  enableSummaryChips: false,
  enableSavedViews: false,
  enableFooter: false,
  enableOpenDetail: false,
  enableRowSelection: false,
  enableBulkActions: false,
  enableCellEditing: false,
  enableActionsColumn: true,
};

// ── Rights category icons (Lucide) ────────────────────────────────────────────
export const RIGHTS_CATEGORY_ICONS = {
  Users,
  Administration: Shield,
  Examinations: GraduationCap,
  Vendors: Database,
  SeqView: ListOrdered,
  System: Settings,
  Security: ShieldCheck,
};
