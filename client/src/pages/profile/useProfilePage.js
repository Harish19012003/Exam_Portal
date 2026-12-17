import { useState, useEffect, useRef } from 'react';
import { useUrlState } from '../../hooks/useUrlState';
import { apiClient } from '../../api/client';
import {
  requestAvatarSignature,
  uploadAvatarToCloudinary,
  saveAvatar,
  removeAvatar,
} from '../../api/avatarApi';
import { validateAvatarFile } from '../../utils/avatarImage';

export function useProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Form fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [permQuery, setPermQuery] = useState('');
  const [permAction, setPermAction] = useState('all');
  const avatarInputRef = useRef(null);
  const [avatarPicked, setAvatarPicked] = useState(null);
  const avatarMenuRef = useRef(null);
  const avatarTriggerRef = useRef(null);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);

  // Close the photo menu on outside click or Escape (focus returns to the camera button).
  useEffect(() => {
    if (!avatarMenuOpen) {
      return undefined;
    }
    const onPointerDown = (e) => {
      if (avatarMenuRef.current && !avatarMenuRef.current.contains(e.target)) {
        setAvatarMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setAvatarMenuOpen(false);
        avatarTriggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [avatarMenuOpen]);
  const [isDarkMode, setIsDarkMode] = useState(
    () => document.documentElement.getAttribute('data-theme') === 'dark',
  );
  useEffect(() => {
    const syncTheme = () => {
      const root = document.documentElement;
      setIsDarkMode(root.getAttribute('data-theme') === 'dark' || root.classList.contains('dark'));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    return () => observer.disconnect();
  }, []);
  const [saving, setSaving] = useState(false);

  // Password change state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [passwordError, setPasswordError] = useState('');

  // 2FA TOTP state
  const [showTwoFactorSetupModal, setShowTwoFactorSetupModal] = useState(false);
  const [twoFactorSetupData, setTwoFactorSetupData] = useState(null);
  const [twoFactorSetupLoading, setTwoFactorSetupLoading] = useState(false);
  const [twoFactorVerifyCode, setTwoFactorVerifyCode] = useState('');
  const [twoFactorVerifyLoading, setTwoFactorVerifyLoading] = useState(false);
  const [twoFactorVerifyError, setTwoFactorVerifyError] = useState('');
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackupCodes, setCopiedBackupCodes] = useState(false);

  // Disable 2FA state
  const [showDisable2FAModal, setShowDisable2FAModal] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [disableLoading, setDisableLoading] = useState(false);
  const [disableError, setDisableError] = useState('');

  // Active section tab: 'details' | 'security' | 'permissions'
  const [activeTab, setActiveTab] = useUrlState('tab', 'details', ['details', 'security', 'permissions']);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await apiClient.get('/users/profile');
      const data = response.data?.data || {};
      setProfile(data);
      setFirstName(data.first_name || '');
      setLastName(data.last_name || '');
      setPhone(data.phone_number || '');
      setTimezone(data.timezone || 'Asia/Kolkata');

      // Update localStorage cached user object
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      localStorage.setItem('user', JSON.stringify({ ...stored, ...data }));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load profile details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setSuccessMsg('');
    setError('');
    setSaving(true);

    try {
      const response = await apiClient.patch('/users/profile', {
        first_name: firstName,
        last_name: lastName,
        phone_number: phone,
        timezone,
      });

      const updated = response.data?.data || {};
      setProfile((prev) => ({ ...prev, ...updated }));

      // Update localStorage so sidebar immediately reflects new name
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      const newStored = { ...stored, ...updated };
      localStorage.setItem('user', JSON.stringify(newStored));
      window.dispatchEvent(new Event('user-profile-updated'));

      setSuccessMsg('Profile updated successfully!');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  /** Keep the cached user (used by the sidebar) and local profile in sync with the new picture. */
  const applyAvatar = (url) => {
    setProfile((prev) => ({ ...prev, avatar_url: url || null }));
    try {
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      localStorage.setItem('user', JSON.stringify({ ...stored, avatar_url: url || null }));
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new Event('user-profile-updated'));
  };

  const handleAvatarSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSuccessMsg('');
    setError('');
    try {
      validateAvatarFile(file);
      setAvatarPicked(file);
    } catch (err) {
      setError(err.message || 'Could not open that image');
    }
  };

  // Called by the crop dialog: only the adjusted square is uploaded.
  const uploadCroppedAvatar = async (cropped) => {
    setAvatarBusy(true);
    try {
      const signature = await requestAvatarSignature();
      const uploaded = await uploadAvatarToCloudinary(cropped, signature);
      const saved = await saveAvatar({ secure_url: uploaded.secure_url, public_id: uploaded.public_id });
      applyAvatar(saved?.avatar_url || uploaded.secure_url);
      setSuccessMsg('Profile photo updated');
      setTimeout(() => setSuccessMsg(''), 4000);
      setAvatarPicked(null);
    } catch (err) {
      setAvatarPicked(null);
      setError(err.response?.data?.message || err.message || 'Could not upload your photo');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarRemove = async () => {
    if (!window.confirm('Remove your profile photo?')) return;
    setSuccessMsg('');
    setError('');
    setAvatarBusy(true);
    try {
      await removeAvatar();
      applyAvatar(null);
      setSuccessMsg('Profile photo removed');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not remove your photo');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    setPasswordSuccess('');
    setPasswordError('');

    if (newPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match');
      return;
    }

    setPasswordSaving(true);

    try {
      await apiClient.patch('/users/profile', {
        password: newPassword,
      });

      setPasswordSuccess('Password changed successfully!');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => setPasswordSuccess(''), 4000);
    } catch (err) {
      setPasswordError(err.response?.data?.message || 'Failed to update password');
    } finally {
      setPasswordSaving(false);
    }
  };

  // Start 2FA Setup
  const handleStart2FASetup = async () => {
    try {
      setTwoFactorSetupLoading(true);
      setError('');
      setTwoFactorVerifyError('');
      setTwoFactorVerifyCode('');
      const response = await apiClient.post('/auth/2fa/setup');
      setTwoFactorSetupData(response.data?.data || null);
      setShowTwoFactorSetupModal(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to initialize 2FA setup');
    } finally {
      setTwoFactorSetupLoading(false);
    }
  };

  // Verify and Enable 2FA
  const handleVerifyAndEnable2FA = async (e) => {
    e.preventDefault();
    const cleanCode = twoFactorVerifyCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setTwoFactorVerifyError('Please enter the 6-digit code from your authenticator app');
      return;
    }

    setTwoFactorVerifyLoading(true);
    setTwoFactorVerifyError('');

    try {
      await apiClient.post('/auth/2fa/enable', {
        setupToken: twoFactorSetupData?.setupToken,
        code: cleanCode,
      });

      setShowTwoFactorSetupModal(false);
      setSuccessMsg('Two-Factor Authentication (TOTP) activated successfully!');
      setProfile((prev) => ({ ...prev, two_factor_enabled: true }));

      // Update cached user in localStorage
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      localStorage.setItem('user', JSON.stringify({ ...stored, two_factor_enabled: true }));
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      setTwoFactorVerifyError(err.response?.data?.message || 'Invalid 6-digit verification code. Please try again.');
    } finally {
      setTwoFactorVerifyLoading(false);
    }
  };

  // Disable 2FA
  const handleDisable2FA = async (e) => {
    e.preventDefault();
    if (!disablePassword && !disableCode) {
      setDisableError('Please enter your current password or 6-digit code');
      return;
    }

    setDisableLoading(true);
    setDisableError('');

    try {
      await apiClient.post('/auth/2fa/disable', {
        password: disablePassword,
        code: disableCode,
      });

      setShowDisable2FAModal(false);
      setDisablePassword('');
      setDisableCode('');
      setSuccessMsg('Two-Factor Authentication has been disabled.');
      setProfile((prev) => ({ ...prev, two_factor_enabled: false }));

      // Update cached user in localStorage
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      localStorage.setItem('user', JSON.stringify({ ...stored, two_factor_enabled: false }));
      setTimeout(() => setSuccessMsg(''), 5000);
    } catch (err) {
      setDisableError(err.response?.data?.message || 'Failed to disable 2FA. Please verify your credentials.');
    } finally {
      setDisableLoading(false);
    }
  };

  const copyText = (text, type) => {
    navigator.clipboard.writeText(text);
    if (type === 'secret') {
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2500);
    } else if (type === 'backup') {
      setCopiedBackupCodes(true);
      setTimeout(() => setCopiedBackupCodes(false), 2500);
    }
  };

  return {
    profile, setProfile, loading, error, setError, successMsg, setSuccessMsg,
    firstName, setFirstName, lastName, setLastName, phone, setPhone, timezone, setTimezone,
    avatarBusy, setAvatarBusy, permQuery, setPermQuery, permAction, setPermAction,
    avatarInputRef, avatarPicked, setAvatarPicked, avatarMenuRef, avatarTriggerRef, avatarMenuOpen, setAvatarMenuOpen,
    isDarkMode, saving, setSaving,
    newPassword, setNewPassword, confirmPassword, setConfirmPassword, showPassword, setShowPassword,
    passwordSaving, passwordSuccess, setPasswordSuccess, passwordError, setPasswordError,
    showTwoFactorSetupModal, setShowTwoFactorSetupModal, twoFactorSetupData, setTwoFactorSetupData,
    twoFactorSetupLoading, twoFactorVerifyCode, setTwoFactorVerifyCode, twoFactorVerifyLoading,
    twoFactorVerifyError, setTwoFactorVerifyError, copiedSecret, copiedBackupCodes,
    showDisable2FAModal, setShowDisable2FAModal, disablePassword, setDisablePassword,
    disableCode, setDisableCode, disableLoading, disableError, setDisableError,
    activeTab, setActiveTab,
    handleUpdateProfile, uploadCroppedAvatar, handleAvatarSelected, handleAvatarRemove,
    handleUpdatePassword, handleStart2FASetup, handleVerifyAndEnable2FA, handleDisable2FA, copyText,
  };
}
