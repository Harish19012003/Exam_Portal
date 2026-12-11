/**
 * UserTransferModal.jsx
 * Confirmation dialog for transferring the Primary Super Admin tag to another
 * active super-admin account. Requires the user to type "TRANSFER" to confirm.
 */
import React from 'react';
import { X, AlertTriangle, Zap } from 'lucide-react';

export const UserTransferModal = ({
  targetUser,
  confirmText,
  onConfirmTextChange,
  submitting,
  onClose,
  onSubmit,
}) => (
  <div className="modal-overlay" onClick={() => !submitting && onClose()}>
    <div
      className="modal-content modal-transfer-primary"
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label="Transfer Primary Super Admin Tag"
    >
      {/* Header */}
      <div className="modal-header">
        <div className="transfer-modal-header-title">
          <div className="transfer-header-icon">
            <Zap size={18} fill="currentColor" />
          </div>
          <div>
            <h2 className="modal-title">Transfer Primary Tag</h2>
            <p className="modal-subtitle">Reassign supreme system authority to another Super Admin</p>
          </div>
        </div>
        <button
          className="modal-close-btn"
          onClick={() => !submitting && onClose()}
          title="Close"
          aria-label="Close"
        >
          <X size={18} />
        </button>
      </div>

      {/* Body */}
      <form onSubmit={onSubmit} className="transfer-modal-body">
        {/* Target User Info Card */}
        <div className="transfer-target-card">
          <div className="transfer-target-avatar">
            {(targetUser.first_name?.[0] || targetUser.email?.[0] || 'U').toUpperCase()}
          </div>
          <div className="transfer-target-info">
            <div className="transfer-target-name">
              {[targetUser.first_name, targetUser.last_name].filter(Boolean).join(' ') || 'Super Admin'}
            </div>
            <div className="transfer-target-email">{targetUser.email}</div>
            <div className="transfer-target-role-flow">
              <span className="badge-role super_admin">SUPER ADMIN</span>
              <span className="transfer-arrow">&rarr;</span>
              <span className="profile-primary-badge">
                <Zap size={11} strokeWidth={2.4} fill="currentColor" />
                <span>Primary Super Admin</span>
              </span>
            </div>
          </div>
        </div>

        {/* Warning Notice */}
        <div className="transfer-warning-box">
          <AlertTriangle size={18} className="transfer-warning-icon" />
          <div className="transfer-warning-text">
            <div className="transfer-warning-title">Irreversible Ownership Transfer</div>
            <p>
              Transferring the Primary tag to{' '}
              <strong>{targetUser.first_name || targetUser.email}</strong> will make them the supreme
              administrator of the entire portal.
            </p>
            <p>
              Your account will automatically be demoted to a regular Super Admin. You will forfeit
              exclusive Primary Admin locks and rights.
            </p>
          </div>
        </div>

        {/* Security Confirmation Input */}
        <div className="transfer-confirmation-field">
          <label htmlFor="transfer-confirm-input">
            To confirm, type <strong>TRANSFER</strong> below:
          </label>
          <input
            id="transfer-confirm-input"
            type="text"
            className="form-input"
            placeholder="TRANSFER"
            value={confirmText}
            onChange={(e) => onConfirmTextChange(e.target.value)}
            autoComplete="off"
            autoFocus
            required
          />
        </div>

        <div className="modal-footer transfer-modal-footer">
          <button
            type="button"
            className="btn-secondary"
            onClick={onClose}
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="btn-confirm-transfer"
            disabled={confirmText.trim().toUpperCase() !== 'TRANSFER' || submitting}
          >
            <Zap size={14} fill="currentColor" />
            <span>{submitting ? 'Transferring Authority...' : 'Confirm Transfer'}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
);
