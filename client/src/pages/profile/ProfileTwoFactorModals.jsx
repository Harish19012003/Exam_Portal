import React from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Shield,
  Smartphone,
  X,
} from 'lucide-react';

export const ProfileTwoFactorModals = ({
  showTwoFactorSetupModal,
  setShowTwoFactorSetupModal,
  twoFactorSetupData,
  twoFactorVerifyCode,
  setTwoFactorVerifyCode,
  twoFactorVerifyError,
  twoFactorVerifyLoading,
  handleVerifyAndEnable2FA,
  copiedSecret,
  copiedBackupCodes,
  copyText,
  showDisable2FAModal,
  setShowDisable2FAModal,
  disablePassword,
  setDisablePassword,
  disableCode,
  setDisableCode,
  disableError,
  disableLoading,
  handleDisable2FA,
}) => (
  <>
      {/* 2FA SETUP MODAL */}
      {showTwoFactorSetupModal && twoFactorSetupData && (
        <div className="profile-modal-backdrop" onClick={() => setShowTwoFactorSetupModal(false)}>
          <div className="profile-modal-dialog profile-2fa-modal" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-header">
              <div className="profile-modal-title-wrap">
                <div className="profile-modal-icon-badge">
                  <Smartphone size={20} />
                </div>
                <div>
                  <h3 className="profile-modal-title">Set up Authenticator App</h3>
                  <p className="profile-modal-subtitle">Google Authenticator, Microsoft Authenticator, Authy, Apple Passwords</p>
                </div>
              </div>
              <button
                type="button"
                className="profile-modal-close-btn"
                onClick={() => setShowTwoFactorSetupModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="profile-modal-body">
              {/* Step 1: Scan QR */}
              <div className="profile-2fa-step">
                <div className="profile-2fa-step-badge">1</div>
                <div className="profile-2fa-step-content">
                  <h4 className="profile-2fa-step-title">Scan this QR Code</h4>
                  <p className="profile-2fa-step-desc">
                    Open your authenticator app, tap <strong>"+"</strong> or <strong>"Add account"</strong>, and scan the QR code.
                  </p>
                  
                  <div className="profile-2fa-qr-wrapper">
                    <img
                      src={twoFactorSetupData.qrCode}
                      alt="Two-Factor QR Code"
                      className="profile-2fa-qr-image"
                    />
                  </div>

                  <div className="profile-2fa-manual-key-box">
                    <span className="profile-2fa-manual-label">Can't scan? Use this setup key:</span>
                    <div className="profile-2fa-key-row">
                      <code className="profile-2fa-key-code">{twoFactorSetupData.secret}</code>
                      <button
                        type="button"
                        className="profile-2fa-copy-btn"
                        onClick={() => copyText(twoFactorSetupData.secret, 'secret')}
                      >
                        {copiedSecret ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedSecret ? 'Copied' : 'Copy Key'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 2: Backup Codes */}
              <div className="profile-2fa-step">
                <div className="profile-2fa-step-badge">2</div>
                <div className="profile-2fa-step-content">
                  <div className="profile-2fa-backup-header">
                    <div>
                      <h4 className="profile-2fa-step-title">Save Recovery Backup Codes</h4>
                      <p className="profile-2fa-step-desc">
                        If you ever lose access to your phone, each of these one-time codes can be used once to log in.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="profile-2fa-copy-backup-btn"
                      onClick={() => copyText(twoFactorSetupData.backupCodes.join('\n'), 'backup')}
                    >
                      {copiedBackupCodes ? <Check size={14} /> : <Copy size={14} />}
                      <span>{copiedBackupCodes ? 'Copied All' : 'Copy All Codes'}</span>
                    </button>
                  </div>

                  <div className="profile-2fa-backup-grid">
                    {twoFactorSetupData.backupCodes.map((code, idx) => (
                      <div key={idx} className="profile-2fa-backup-pill">
                        <code>{code}</code>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Step 3: Enter Code */}
              <div className="profile-2fa-step">
                <div className="profile-2fa-step-badge">3</div>
                <div className="profile-2fa-step-content">
                  <h4 className="profile-2fa-step-title">Verify 6-Digit Code</h4>
                  <p className="profile-2fa-step-desc">
                    Enter the rolling 6-digit code currently displayed in your authenticator app to complete activation.
                  </p>

                  {twoFactorVerifyError && (
                    <div className="profile-modal-error">
                      <AlertCircle size={16} />
                      <span>{twoFactorVerifyError}</span>
                    </div>
                  )}

                  <form className="profile-2fa-verify-form" onSubmit={handleVerifyAndEnable2FA}>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      autoFocus
                      placeholder="••••••"
                      className="profile-2fa-code-input"
                      value={twoFactorVerifyCode}
                      onChange={(e) => setTwoFactorVerifyCode(e.target.value.replace(/\D/g, ''))}
                    />

                    <button
                      type="submit"
                      className="profile-2fa-submit-btn"
                      disabled={twoFactorVerifyLoading || twoFactorVerifyCode.length !== 6}
                    >
                      <CheckCircle2 size={16} />
                      <span>{twoFactorVerifyLoading ? 'Verifying code...' : 'Verify & Enable 2FA'}</span>
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DISABLE 2FA MODAL */}
      {showDisable2FAModal && (
        <div className="profile-modal-backdrop" onClick={() => setShowDisable2FAModal(false)}>
          <div className="profile-modal-dialog profile-disable-2fa-modal" onClick={(e) => e.stopPropagation()}>
            <div className="profile-modal-header">
              <div className="profile-modal-title-wrap">
                <div className="profile-modal-icon-badge danger">
                  <Shield size={20} />
                </div>
                <div>
                  <h3 className="profile-modal-title">Disable Two-Factor Authentication</h3>
                  <p className="profile-modal-subtitle">Turn off authenticator app verification</p>
                </div>
              </div>
              <button
                type="button"
                className="profile-modal-close-btn"
                onClick={() => setShowDisable2FAModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleDisable2FA} className="profile-disable-form">
              <div className="profile-disable-warning">
                <AlertCircle size={18} />
                <span>Disabling 2FA reduces account security. Anyone who knows your password can log in without a secondary check.</span>
              </div>

              {disableError && (
                <div className="profile-modal-error">
                  <AlertCircle size={16} />
                  <span>{disableError}</span>
                </div>
              )}

              <div className="profile-form-group">
                <label className="profile-label">Current Account Password</label>
                <input
                  type="password"
                  className="profile-input"
                  placeholder="Enter your current password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                />
              </div>

              <div className="profile-disable-or-divider">
                <span>OR</span>
              </div>

              <div className="profile-form-group">
                <label className="profile-label">Current 6-Digit Authenticator Code</label>
                <input
                  type="text"
                  maxLength={6}
                  className="profile-input"
                  placeholder="••••••"
                  value={disableCode}
                  onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, ''))}
                />
              </div>

              <div className="profile-modal-actions">
                <button
                  type="button"
                  className="profile-modal-cancel-btn"
                  onClick={() => setShowDisable2FAModal(false)}
                  disabled={disableLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="profile-modal-danger-btn"
                  disabled={disableLoading || (!disablePassword && !disableCode)}
                >
                  {disableLoading ? 'Disabling...' : 'Confirm & Turn Off 2FA'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

  </>
);
