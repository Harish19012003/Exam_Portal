/**
 * UserCreateModal.jsx
 * Modal panel for provisioning a new portal user account.
 */
import React from 'react';
import { Plus, X, ShieldAlert } from 'lucide-react';
import { SearchableSelect } from '../exams/SearchableSelect';
import { ROLE_SELECT_OPTIONS, STATUS_SELECT_OPTIONS, TIMEZONES } from './usersPageHelpers';
import { RightsChecklist, VISIBLE_RIGHT_IDS } from './RightsChecklist';
import { DEFAULT_ROLE_PERMISSIONS } from '@exam-view/shared';

export const UserCreateModal = ({ createForm, setCreateForm, submitting, onClose, onSubmit }) => (
  <div className="modal-overlay" onClick={onClose}>
    <div
      className="modal-content modal-form-panel"
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label="Create New Portal Account"
    >
      {/* Header */}
      <div className="modal-header">
        <div className="modal-title-group">
          <h2 className="modal-title">
            <Plus size={18} className="modal-title-icon" />
            <span>Create New Portal Account</span>
          </h2>
          <p className="modal-subtitle">Provision a new administrative or standard user account</p>
        </div>
        <button className="modal-close-btn" onClick={onClose} title="Close" aria-label="Close">
          <X size={18} />
        </button>
      </div>

      {/* Form */}
      <form onSubmit={onSubmit} className="modal-form-container">
        <div className="modal-body">
          {/* Name row */}
          <div className="form-row">
            <div className="form-group">
              <label>First Name</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Alex"
                value={createForm.first_name}
                onChange={(e) => setCreateForm({ ...createForm, first_name: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>Last Name</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Morgan"
                value={createForm.last_name}
                onChange={(e) => setCreateForm({ ...createForm, last_name: e.target.value })}
                required
              />
            </div>
          </div>

          {/* Email */}
          <div className="form-group">
            <label>Email Address</label>
            <input
              type="email"
              className="form-input"
              placeholder="user@examview.com"
              value={createForm.email}
              onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
              required
            />
          </div>

          {/* Phone */}
          <div className="form-group">
            <label>Phone Number (Optional)</label>
            <input
              type="tel"
              className="form-input"
              placeholder="e.g. +1 555-0199 or +91 9876543210"
              value={createForm.phone_number}
              onChange={(e) => setCreateForm({ ...createForm, phone_number: e.target.value })}
            />
          </div>

          {/* Password */}
          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              className="form-input"
              placeholder="••••••••"
              value={createForm.password}
              onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
              required
            />
          </div>

          {/* Role + Status row */}
          <div className="form-row">
            <div className="form-group">
              <label>Assign Role</label>
              <SearchableSelect
                portal
                className="users-form-select"
                ariaLabel="Role"
                value={createForm.role}
                options={ROLE_SELECT_OPTIONS}
                onChange={(newRole) =>
                  setCreateForm({
                    ...createForm,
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
                value={createForm.status}
                options={STATUS_SELECT_OPTIONS}
                onChange={(value) => setCreateForm({ ...createForm, status: value })}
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
              value={createForm.timezone}
              options={TIMEZONES}
              onChange={(value) => setCreateForm({ ...createForm, timezone: value })}
            />
          </div>

          {/* 2FA informational notice */}
          <div className="toggle-field twofa-info-field">
            <div className="toggle-field-label">
              <span className="toggle-title">Two-Factor Authentication (2FA)</span>
              <span className="toggle-sub">
                Disabled by default. For security reasons, 2FA must be configured and verified by
                the user themselves from their profile settings after login.
              </span>
            </div>
            <div className="twofa-action-controls">
              <span className="badge-2fa-status disabled">
                <ShieldAlert size={13} />
                <span>User Setup Only</span>
              </span>
            </div>
          </div>

          {/* Granular Rights Checklist */}
          <div className="rights-section-header">
            <span>Granular Security Rights</span>
            <button
              type="button"
              className="quick-rights-toggle"
              onClick={() => {
                const hasAll = VISIBLE_RIGHT_IDS.every((id) => createForm.permissions.includes(id));
                const next = hasAll
                  ? createForm.permissions.filter((id) => !VISIBLE_RIGHT_IDS.includes(id))
                  : [...new Set([...createForm.permissions, ...VISIBLE_RIGHT_IDS])];
                setCreateForm({ ...createForm, permissions: next });
              }}
            >
              Toggle All
            </button>
          </div>

          <RightsChecklist
            selected={createForm.permissions}
            onChange={(permissions) => setCreateForm({ ...createForm, permissions })}
          />
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Creating User...' : 'Create Account'}
          </button>
        </div>
      </form>
    </div>
  </div>
);
