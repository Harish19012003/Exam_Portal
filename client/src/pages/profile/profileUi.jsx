import React from 'react';
import {
  Users,
  FileText,
  Building2,
  Settings,
  ScrollText,
  ShieldCheck,
} from 'lucide-react';

export const TIMEZONE_OPTIONS = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST - UTC+05:30)' },
  { value: 'UTC', label: 'UTC (Coordinated Universal Time)' },
  { value: 'America/New_York', label: 'America/New_York (EST - UTC-05:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST - UTC+00:00)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST - UTC+04:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT - UTC+08:00)' },
];
export const TIMEZONE_LABELS = TIMEZONE_OPTIONS.map((o) => o.label);

export const PanelHeader = ({ icon: Icon, title, subtitle, aside }) => (
  <div className="profile-panel-header">
    <span className="profile-panel-icon"><Icon size={20} aria-hidden="true" /></span>
    <div className="profile-panel-heading">
      <h2 className="profile-panel-title">{title}</h2>
      <p className="profile-panel-subtitle">{subtitle}</p>
    </div>
    {aside}
  </div>
);

export const passwordStrength = (pw) => {
  if (!pw) return { score: 0, label: '' };
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (pw.length >= 12) score += 1;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw) && /\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  if (pw.length < 8) score = Math.min(score, 1);
  return { score, label: ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][score] };
};

export const ACTION_LABELS = { view: 'View', create: 'Create', update: 'Edit', delete: 'Delete', manage: 'Manage' };
export const ACTION_TONES = { view: 'info', create: 'ok', update: 'warn', delete: 'danger', manage: 'primary' };
export const ACTION_ORDER = ['view', 'create', 'update', 'delete', 'manage'];
export const AREA_ICONS = {
  users: Users,
  roles: ShieldCheck,
  exams: FileText,
  vendors: Building2,
  consignees: Building2,
  locations: Building2,
  settings: Settings,
  audit_logs: ScrollText,
};

const titleCase = (text) => String(text).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

export const groupPermissions = (list) => {
  const groups = new Map();
  list.forEach((code) => {
    const [areaRaw, actionRaw] = String(code).split(':');
    const area = actionRaw ? areaRaw : 'other';
    const action = actionRaw || areaRaw;
    if (!groups.has(area)) groups.set(area, []);
    groups.get(area).push({ code: String(code), action, label: ACTION_LABELS[action] || titleCase(action) });
  });
  return [...groups.entries()].map(([area, items]) => ({ area, title: titleCase(area), items }));
};