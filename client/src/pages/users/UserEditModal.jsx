/**
 * UserEditModal.jsx
 * Edit panel for an existing portal user: identity, role, timezone, 2FA, rights.
 * Also surfaces the Transfer Primary and Personal Access shortcuts.
 */
import React from 'react';
import {
  X,
  AlertTriangle,
  Zap,
  ShieldCheck,
  ShieldAlert,
  ShieldOff,
  Crown,
  Globe,
  Shield,
  User,
} from 'lucide-react';
import { SearchableSelect } from '../exams/SearchableSelect';
import { ROLE_SELECT_OPTIONS, STATUS_SELECT_OPTIONS, TIMEZONES } from './usersPageHelpers';
import { RightsChecklist, VISIBLE_RIGHT_IDS } from './RightsChecklist';
import { AVAILABLE_RIGHTS, DEFAULT_ROLE_PERMISSIONS } from '@exam-view/shared';

// ── Helper ────────────────────────────────────────────────────────────────────
const renderRoleBadge = (role) => {
  switch (role) {
    case 'super_admin':
      return (
        <span className="role-badge-pill super_admin">
          <Crown size={12} />
          <span>Super Admin</span>
        </span>
      );
    case 'global_admin':
      return (
        <span className="role-badge-pill global_admin">
          <Globe size={12} />
          <span>Global Admin</span>
        </span>
      );
    case 'admin':
      return (
        <span className="role-badge-pill admin">
          <Shield size={12} />
          <span>Admin</span>
        </span>
      );
    default:
      return (
        <span className="role-badge-pill user">
          <User size={12} />
          <span>User</span>
        </span>
      );
  }
};

// ── Component ─────────────────────────────────────────────────────────────────
export const UserEditModal = ({
  selectedUser,
  editForm,
  setEditForm,
  submitting,
  isSuperAdmin,
  isPrimaryAdmin,
  canDisable2FA,
  onClose,
  onSubmit,
  onDisable2FA,
  onOpenTransfer,
  onOpenAccess,
}) => (
  <div className="modal-overlay" onClick={onClose}>
    <div
      className="modal-content modal-edit-user"
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label="Edit User & Permissions"
    >
      {/* Header */}
      <div className="modal-header">
        <div className="modal-user-identity-header">
          <div className={`modal-user-avatar ${selectedUser.is_primary ? 'is-primary' : ''}`}>
            {(selectedUser.first_name?.[0] || selectedUser.email?.[0] || 'U').toUpperCase()}
          </div>
          <div className="modal-user-identity-text">
            <div className="modal-user-title-row">
              <h2 className="modal-title">
                {[selectedUser.first_name, selectedUser.last_name].filter(Boolean).join(' ') || 'User'}
              </h2>
              {selectedUser.is_primary && (
                <span className="profile-primary-badge" title="Primary Super Admin with supreme authority">
                  <Zap size={11} strokeWidth={2.4} fill="currentColor" />
                  <span>Primary Admin</span>
                </span>
              )}
            </div>
            <div className="modal-user-sub-row">
              <span className="modal-user-email">{selectedUser.email}</span>
              <span className="modal-sub-sep">&bull;</span>
              {renderRoleBadge(editForm.role || selectedUser.role)}
              <span
                className={`profile-status-badge ${editForm.status || selectedUser.status || 'active'}`}
              >
                <span className="status-dot" />
                <span>{(editForm.status || selectedUser.status || 'active').toUpperCase()}</span>
              </span>
            </div>
          </div>
        </div>
        <button className="modal-close-btn" onClick={onClose} title="Close" aria-label="Close">
          <X size={18} />
        </button>
      </div>

      {/* Form */}
      <form onSubmit={onSubmit} className="modal-form-container">
        <div className="modal-body">
          {/* Primary admin warning */}
          {selectedUser.is_primary && (
            <div className="primary-admin-warning">
              <AlertTriangle size={16} />
              <span>
                <strong>Primary Super Admin:</strong> This account holds supreme system authority.
                The primary admin role cannot be demoted.
              </span>
            </div>
          )}

          {/* Personal Access link (non-super-admin targets only) */}
          {isSuperAdmin && selectedUser.role !== 'super_admin' && (
            <div className="perm-open-row">
              <span>Pages, tables, columns and rows this user can reach come from their groups.</span>
              <button
                type="button"
                className="perm-open-btn"
                onClick={() => {
                  onClose();
                  onOpenAccess(selectedUser);
                }}
              >
                Personal access…
              </button>
            </div>
          )}

          {/* Transfer Primary banner */}
          {isPrimaryAdmin &&
            !selectedUser.is_primary &&
            selectedUser.role === 'super_admin' &&
            selectedUser.status === 'active' && (
              <div className="transfer-primary-banner">
                <div className="transfer-primary-icon-wrap">
                  <Zap size={18} fill="currentColor" />
                </div>
                <div className="transfer-primary-details">
                  <span className="transfer-primary-title">Transfer Primary Ownership</span>
                  <span className="transfer-primary-sub">
                    Assign supreme Primary Super Admin authority to this account. Your account will
                    automatically step down to standard Super Admin.
                  </span>
                </div>
                <button
                  type="button"
                  className="btn-transfer-primary-trigger"
                  onClick={() => onOpenTransfer(selectedUser)}
                  title="Transfer Primary Super Admin authority to this user"
                >
                  <Zap size={13} fill="currentColor" />
                  <span>Transfer Primary Tag</span>
                </button>
              </div>
            )}

          {/* Name row */}
          <div className="form-row">
            <div className="form-group">
              <label>First Name</label>
              <input
                type="text"
                className="form-input"
                value={editForm.first_name}
                onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>Last Name</label>
              <input
                type="text"
                className="form-input"
                value={editForm.last_name}
                onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
                required
              />
            </div>
          </div>

          {/* Email (read-only) */}
          <div className="form-group">
            <label>Email Address</label>
            <input
              type="email"
              className="form-input form-input-disabled"
              value={selectedUser.email}
              disabled
              readOnly
              title="Email address cannot be changed"
            />
          </div>

          {/* Phone */}
          <div className="form-group">
            <label>Phone Number</label>
            <input
              type="tel"
              className="form-input"
              placeholder="e.g. +1 555-0199 or +91 9876543210"
              value={editForm.phone_number}
              onChange={(e) => setEditForm({ ...editForm, phone_number: e.target.value })}
            />
          </div>

          {/* Role + Status row */}
          <div className="form-row">
            <div className="form-group">
              <label>Account Role</label>
              <SearchableSelect
                portal
                className="users-form-select"
                ariaLabel="Role"
                value={editForm.role}
                options={ROLE_SELECT_OPTIONS}
                disabled={selectedUser.is_primary}
                onChange={(newRole) =>
                  setEditForm({
                    ...editForm,
                    role: newRole,
                    permissions: DEFAULT_ROLE_PERMISSIONS[newRole] || [],
                  })
                }
              />
            </div>
            <div className="form-group">
              <label>Status</label>
              <SearchableSelect
                portal
                className="users-form-select"
                ariaLabel="Status"
                value={editForm.status}
                options={STATUS_SELECT_OPTIONS}
                disabled={selectedUser.is_primary}
                onChange={(value) => setEditForm({ ...editForm, status: value })}
              />
            </div>
          </div>

          {/* Timezone */}
          <div className="form-group">
            <label>User Timezone</label>
            <SearchableSelect
              portal
              className="users-form-select"
              ariaLabel="Timezone"
              value={editForm.timezone}
              options={TIMEZONES}
              onChange={(value) => setEditForm({ ...editForm, timezone: value })}
            />
          </div>

          {/* 2FA Status & Admin Management */}
          <div className="toggle-field twofa-management-field">
            <div className="toggle-field-label">
              <span className="toggle-title">Two-Factor Authentication (2FA)</span>
              <span className="toggle-sub">
                {selectedUser.two_factor_enabled
                  ? 'Active — account protected by two-factor authentication'
                  : 'Two-factor authentication is disabled. 2FA can only be enabled by the user in their own profile settings.'}
              </span>
            </div>
            <div className="twofa-action-controls">
              {selectedUser.two_factor_enabled ? (
                <div className="twofa-status-group">
                  <span className="badge-2fa-status enabled">
                    <ShieldCheck size={13} />
                    <span>Active</span>
                  </span>
                  {canDisable2FA && (
                    <button
                      type="button"
                      className="btn-disable-2fa-action"
                      onClick={() => onDisable2FA(selectedUser.id, selectedUser.email)}
                      title="Disable 2FA for this user"
                    >
                      <ShieldOff size={13} />
                      <span>Disable 2FA</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="twofa-status-group">
                  <span className="badge-2fa-status disabled">
                    <ShieldAlert size={13} />
                    <span>Disabled</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Granular Rights Checklist */}
          <div className="rights-section-header">
            <span>Authorized Rights &amp; Permissions</span>
            <button
              type="button"
              className="quick-rights-toggle"
              onClick={() => {
                const hasAll = VISIBLE_RIGHT_IDS.every((id) => editForm.permissions.includes(id));
                const next = hasAll
                  ? editForm.permissions.filter((id) => !VISIBLE_RIGHT_IDS.includes(id))
                  : [...new Set([...editForm.permissions, ...VISIBLE_RIGHT_IDS])];
                setEditForm({ ...editForm, permissions: next });
              }}
            >
              Toggle All
            </button>
          </div>

          <RightsChecklist
            selected={editForm.permissions}
            onChange={(permissions) => setEditForm({ ...editForm, permissions })}
          />
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Saving Changes...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  </div>
);
