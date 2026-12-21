/**
 * useUsersPageState.js
 * Central state + operations hook for UsersPage.
 *
 * Returns all state values and handler callbacks needed by the page component.
 * No JSX is emitted here — raw row-action rendering stays in UsersPage.jsx so
 * this file can remain a plain .js module.
 */
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useUrlState } from '../../hooks/useUrlState';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../api/queryKeys';
import {
  useInvalidateUsers,
  useUsersList,
  useUserTags,
  useUserGroups,
  useUserTableConfig,
} from '../../hooks/useUsersQuery';
import { useTableLayoutPrefs } from '../../hooks/useTableLayoutPrefs';
import { usePortalTableFeatures } from '../../hooks/usePortalTableFeatures';
import { TABLE_IDS } from '../../constants/tableIds';
import { DEFAULT_ROLE_PERMISSIONS } from '@exam-view/shared';
import { apiClient } from '../../api/client';
import { useConfirm, useFeedback } from '../../feedback';
import { useToast } from '../../components/ui/Toast';
import {
  buildUserColumns,
  buildUserImportColumns,
  ROLE_LABELS,
  ROLE_VALUE_FROM_LABEL,
  STATUS_LABELS,
  STATUS_VALUE_FROM_LABEL,
  USER_TABLE_DEFAULTS,
} from './usersPageHelpers';
import { importUsersRows } from './usersImportHandler';

export function useUsersPageState() {
  const confirm = useConfirm();
  const { show: showFeedback } = useFeedback();
  const usersQuery = useUsersList();
  const tagsQuery = useUserTags();
  const groupsQuery = useUserGroups();
  const tableConfigQuery = useUserTableConfig();
  const queryClient = useQueryClient();
  const {
    invalidateList: invalidateUsersList,
    refetchList: refetchUsersList,
    setList: setUsersList,
  } = useInvalidateUsers();

  const users = usersQuery.data || [];
  const loading = usersQuery.isPending && !usersQuery.data;

  // ── Toast helpers ─────────────────────────────────────────────────────────
  const { addToast } = useToast();
  const setSuccessMsg = useCallback(
    (message) => { if (message) addToast(message, 'success'); },
    [addToast],
  );
  const setError = useCallback(
    (message) => { if (message) addToast(message, 'error'); },
    [addToast],
  );

  // ── Active tab ────────────────────────────────────────────────────────────
  // 'all' | 'role:<role>' | 'tag:<id>' | 'group:<id>'
  const [activeTab, setActiveTab] = useUrlState('utab', 'all');

  // ── Stats visibility (persisted in localStorage) ──────────────────────────
  const [showStats, setShowStats] = useState(() => {
    try { return localStorage.getItem('users_show_stats_v2') === 'true'; } catch { return false; }
  });
  const toggleStats = () => {
    setShowStats((prev) => {
      const next = !prev;
      try { localStorage.setItem('users_show_stats_v2', String(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // ── Modal open states ─────────────────────────────────────────────────────
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isBulkUploadModalOpen, setIsBulkUploadModalOpen] = useState(false);
  const [bulkImportJob, setBulkImportJob] = useState(null); // { done, total, label } | null
  const [submitting, setSubmitting] = useState(false);

  // ── Active user (edit drawer) ─────────────────────────────────────────────
  const [selectedUser, setSelectedUser] = useState(null);

  // ── Create form ───────────────────────────────────────────────────────────
  const [createForm, setCreateForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone_number: '',
    password: '',
    role: 'user',
    status: 'active',
    timezone: 'UTC',
    two_factor_enabled: false,
    permissions: DEFAULT_ROLE_PERMISSIONS.user || [],
  });

  // ── Edit form ─────────────────────────────────────────────────────────────
  const [editForm, setEditForm] = useState({
    first_name: '',
    last_name: '',
    phone_number: '',
    role: 'user',
    status: 'active',
    timezone: 'UTC',
    two_factor_enabled: false,
    permissions: [],
  });

  // ── Current logged-in user (read from localStorage) ───────────────────────
  const [currentUser, setCurrentUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}'); } catch { return {}; }
  });
  const isSuperAdmin = currentUser?.role === 'super_admin';
  const isPrimaryAdmin = Boolean(currentUser?.is_primary);
  const canDisable2FA = ['super_admin', 'global_admin', 'admin'].includes(currentUser?.role);

  // Sync currentUser when another tab updates localStorage
  useEffect(() => {
    const handleStorageChange = () => {
      try { setCurrentUser(JSON.parse(localStorage.getItem('user') || '{}')); }
      catch { setCurrentUser({}); }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // ── Transfer Primary state ────────────────────────────────────────────────
  const [transferTargetUser, setTransferTargetUser] = useState(null);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferConfirmText, setTransferConfirmText] = useState('');
  const [transferSubmitting, setTransferSubmitting] = useState(false);

  const handleOpenTransferModal = (user) => {
    setTransferTargetUser(user);
    setTransferConfirmText('');
    setIsTransferModalOpen(true);
  };

  const handleTransferPrimarySubmit = async (e) => {
    e.preventDefault();
    if (!transferTargetUser || transferConfirmText.trim().toUpperCase() !== 'TRANSFER') return;
    try {
      setTransferSubmitting(true);
      const response = await apiClient.post(`/users/${transferTargetUser.id}/transfer-primary`);
      setSuccessMsg(
        response.data?.data?.message ||
          `Primary Super Admin status successfully transferred to ${transferTargetUser.first_name || ''} ${transferTargetUser.last_name || ''} (${transferTargetUser.email}).`,
      );
      const stored = JSON.parse(localStorage.getItem('user') || '{}');
      const updatedUser = { ...stored, is_primary: false };
      localStorage.setItem('user', JSON.stringify(updatedUser));
      setCurrentUser(updatedUser);
      window.dispatchEvent(new Event('storage'));
      setIsTransferModalOpen(false);
      setTransferTargetUser(null);
      setTransferConfirmText('');
      setIsEditModalOpen(false);
      setSelectedUser(null);
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to transfer Primary Super Admin status.');
    } finally {
      setTransferSubmitting(false);
    }
  };

  // ── Users fetch ───────────────────────────────────────────────────────────
  const fetchUsers = useCallback(async () => {
    try {
      await refetchUsersList();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load users');
    }
  }, [refetchUsersList, setError]);

  useEffect(() => {
    if (usersQuery.isError) {
      setError(usersQuery.error?.response?.data?.message || 'Failed to load users');
    }
  }, [usersQuery.isError, usersQuery.error, setError]);

  // ── Groups ────────────────────────────────────────────────────────────────
  const [groups, setGroups] = useState([]);
  const [groupModal, setGroupModal] = useState(null); // null | { group: object | null }
  const [groupSaving, setGroupSaving] = useState(false);
  const [groupError, setGroupError] = useState('');

  useEffect(() => {
    if (Array.isArray(groupsQuery.data)) setGroups(groupsQuery.data);
  }, [groupsQuery.data]);

  const fetchGroups = useCallback(async () => {
    try {
      const result = await groupsQuery.refetch();
      setGroups(result.data || []);
    } catch {
      setGroups([]);
    }
  }, [groupsQuery]);

  const closeGroupModal = () => {
    setGroupModal(null);
    setGroupError('');
  };

  const handleSaveGroup = async (payload) => {
    setGroupSaving(true);
    setGroupError('');
    try {
      const existing = groupModal?.group;
      const response = existing
        ? await apiClient.put(`/users/groups/${existing.id}`, payload)
        : await apiClient.post('/users/groups', payload);
      await fetchGroups();
      const saved = response.data.data;
      if (saved?.id) setActiveTab(`group:${saved.id}`);
      closeGroupModal();
    } catch (err) {
      setGroupError(err.response?.data?.message || 'Could not save the group.');
    } finally {
      setGroupSaving(false);
    }
  };

  const handleDeleteGroup = async () => {
    const existing = groupModal?.group;
    if (!existing) return;
    const ok = await confirm({
      title: 'Delete group?',
      message: `Delete the group "${existing.name}"?`,
      tertiary: 'The users stay; only the group is removed.',
      confirmLabel: 'Delete group',
      destructive: true,
    });
    if (!ok) return;
    setGroupSaving(true);
    try {
      await apiClient.delete(`/users/groups/${existing.id}`);
      await fetchGroups();
      if (activeTab === `group:${existing.id}`) setActiveTab('all');
      closeGroupModal();
    } catch (err) {
      setGroupError(err.response?.data?.message || 'Could not delete the group.');
    } finally {
      setGroupSaving(false);
    }
  };

  // ── Tags ──────────────────────────────────────────────────────────────────
  const tags = tagsQuery.data || [];
  const [tagsDialogOpen, setTagsDialogOpen] = useState(false);
  const [assignTagsUser, setAssignTagsUser] = useState(null);

  const fetchTags = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.users.tags() });
  }, [queryClient]);

  const refreshUsers = useCallback(async () => {
    try { await invalidateUsersList(); } catch { /* next full load will report */ }
  }, [invalidateUsersList]);

  const tagById = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  const tagIdByName = useMemo(
    () => new Map(tags.map((t) => [String(t.name || '').trim().toLowerCase(), String(t.id)])),
    [tags],
  );

  // ── Personal access overrides (Super Admin only) ──────────────────────────
  const [accessModalUser, setAccessModalUser] = useState(null);
  const [accessSaving, setAccessSaving] = useState(false);
  const [accessError, setAccessError] = useState('');

  const handleSaveAccess = async (overrides) => {
    if (!accessModalUser) return;
    setAccessSaving(true);
    setAccessError('');
    try {
      await apiClient.put(`/users/${accessModalUser.id}`, { access_overrides: overrides });
      setSuccessMsg(`Access for ${accessModalUser.email} saved.`);
      setAccessModalUser(null);
      await fetchUsers();
    } catch (err) {
      setAccessError(err.response?.data?.message || 'Could not save access.');
    } finally {
      setAccessSaving(false);
    }
  };

  // ── Modal body-scroll lock + ESC handler ──────────────────────────────────
  useEffect(() => {
    const isAnyOpen =
      isEditModalOpen || isCreateModalOpen || isBulkUploadModalOpen || isTransferModalOpen;
    if (isAnyOpen) {
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e) => {
        if (e.key === 'Escape' && !transferSubmitting) {
          setIsEditModalOpen(false);
          setIsCreateModalOpen(false);
          setIsBulkUploadModalOpen(false);
          setIsTransferModalOpen(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        document.body.style.overflow = '';
        window.removeEventListener('keydown', handleKeyDown);
      };
    } else {
      document.body.style.overflow = '';
    }
  }, [isEditModalOpen, isCreateModalOpen, isBulkUploadModalOpen, isTransferModalOpen, transferSubmitting]);

  // ── Stats values ──────────────────────────────────────────────────────────
  const totalUsers = users.length;
  const superAdminCount = users.filter((u) => u.role === 'super_admin').length;
  const adminCount = users.filter((u) => u.role === 'admin' || u.role === 'global_admin').length;
  const twoFaEnabledCount = users.filter((u) => Boolean(u.two_factor_enabled)).length;

  // ── Processed / filtered users for the active tab ─────────────────────────
  const processedUsers = useMemo(() => {
    let result = [...users];
    if (activeTab.startsWith('role:')) {
      const role = activeTab.slice(5);
      result = result.filter((u) => u.role === role);
    } else if (activeTab.startsWith('tag:')) {
      const tagId = activeTab.slice(4);
      result = result.filter((u) => (u.tag_ids || []).some((id) => String(id) === tagId));
    } else if (activeTab.startsWith('group:')) {
      const group = groups.find((g) => g.id === activeTab.slice(6));
      const memberIds = new Set((group?.userIds || []).map(String));
      result = result.filter((u) => memberIds.has(String(u.id)));
    }
    // Primary admin first, then most recent activity
    result.sort((a, b) => {
      if (a.is_primary && !b.is_primary) return -1;
      if (!a.is_primary && b.is_primary) return 1;
      const timeA = a.last_active_at ? new Date(a.last_active_at).getTime() : 0;
      const timeB = b.last_active_at ? new Date(b.last_active_at).getTime() : 0;
      return timeB - timeA;
    });
    return result;
  }, [users, groups, activeTab]);

  /** Label for Bulk Import — which tab (All / role / tag / group) is active. */
  const importScope = useMemo(() => {
    if (activeTab === 'all') return { label: 'All users', hint: 'Entire user list' };
    if (activeTab.startsWith('role:')) {
      const role = activeTab.slice(5);
      return { label: ROLE_LABELS[role] || role, hint: 'Role filter' };
    }
    if (activeTab.startsWith('tag:')) {
      const tag = tags.find((t) => String(t.id) === activeTab.slice(4));
      return { label: tag?.name || 'Tag', hint: 'Tag filter' };
    }
    if (activeTab.startsWith('group:')) {
      const group = groups.find((g) => String(g.id) === activeTab.slice(6));
      return { label: group?.name || 'Group', hint: 'Custom group' };
    }
    return { label: 'All users', hint: 'Entire user list' };
  }, [activeTab, tags, groups]);

  /** Existing rows fed to ImportDataModal for match / replace against the active tab. */
  const userImportExistingRows = useMemo(
    () =>
      (processedUsers || []).map((u) => ({
        id: String(u.id),
        values: {
          email: u.email || '',
          user_code: u.user_code || '',
          phone_number: u.phone_number || '',
          first_name: u.first_name || '',
          last_name: u.last_name || '',
        },
      })),
    [processedUsers],
  );

  const userColumns = useMemo(() => buildUserColumns(tags, groups), [tags, groups]);
  const userImportColumns = useMemo(() => buildUserImportColumns(tags), [tags]);

  /** Match keys for the Add / Update / Upsert bar — same as Exams. */
  const userImportMatchKeys = useMemo(
    () => [
      { key: 'email', label: 'Email' },
      { key: 'user_code', label: 'User Code' },
      { key: 'phone_number', label: 'Phone Number' },
    ],
    [],
  );

  // ── Dark mode observer ────────────────────────────────────────────────────
  const [isDarkMode, setIsDarkMode] = useState(
    () => document.documentElement.getAttribute('data-theme') === 'dark',
  );
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDarkMode(document.documentElement.getAttribute('data-theme') === 'dark');
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);

  // ── Layout preferences ────────────────────────────────────────────────────
  const {
    layoutReady,
    layoutPrefs,
    hasUserLayoutOverride,
    layoutEpoch,
    canSaveLayoutAsDefault,
    onLayoutPrefsChange,
    onSaveLayoutAsDefault,
    onResetLayoutToDefault,
  } = useTableLayoutPrefs(TABLE_IDS.USERS);

  // ── Table rows (memoised) ─────────────────────────────────────────────────
  const groupsByUserId = useMemo(() => {
    const map = new Map();
    groups.forEach((g) => {
      if (!g?.name) return;
      (g.userIds || []).forEach((uid) => {
        const key = String(uid);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(g.name);
      });
    });
    map.forEach((names) => names.sort((a, b) => a.localeCompare(b)));
    return map;
  }, [groups]);

  const tableRows = useMemo(
    () =>
      processedUsers.map((u) => ({
        rowId: String(u.id),
        version: 1,
        values: {
          avatar: '',
          full_name: [u.first_name, u.last_name].filter(Boolean).join(' ') || 'User',
          email: u.email || '',
          phone_number: u.phone_number || '',
          user_code: u.user_code || '',
          primary_tag: u.is_primary ? 'Primary' : '',
          tags: (u.tag_ids || [])
            .map((id) => tagById.get(String(id))?.name)
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b)),
          groups: groupsByUserId.get(String(u.id)) || [],
          role: ROLE_LABELS[u.role] || 'User',
          status: STATUS_LABELS[u.status || 'active'] || 'Active',
          two_fa: u.two_factor_enabled ? '2FA ON' : '2FA OFF',
          timezone: u.timezone || 'UTC',
          last_active_at: u.last_active_at || '',
        },
      })),
    [processedUsers, tagById, groupsByUserId],
  );

  // ── Feature Builder ───────────────────────────────────────────────────────
  const canConfigure = isSuperAdmin;
  const portalFeatures = usePortalTableFeatures({
    canConfigure,
    persist: async (features) => {
      const res = await apiClient.put('/users/table-config', { features });
      queryClient.setQueryData(queryKeys.users.tableConfig(), res.data?.data || res.data || { features });
      setSuccessMsg('Feature Builder settings saved for everyone');
      return res;
    },
  });

  const hydrateFeatures = portalFeatures.hydrate;
  const featuresHydratedRef = useRef(false);
  useEffect(() => {
    if (featuresHydratedRef.current || tableConfigQuery.isPending) return;
    featuresHydratedRef.current = true;
    if (tableConfigQuery.isError) {
      hydrateFeatures({ ...USER_TABLE_DEFAULTS });
      return;
    }
    const data = tableConfigQuery.data || {};
    hydrateFeatures({ ...USER_TABLE_DEFAULTS, ...(data.features || {}) });
  }, [hydrateFeatures, tableConfigQuery.isPending, tableConfigQuery.isError, tableConfigQuery.data]);

  // ── Handlers: open Edit ───────────────────────────────────────────────────
  const handleOpenEdit = (user) => {
    setSelectedUser(user);
    let parsedPerms = [];
    if (Array.isArray(user.permissions)) {
      parsedPerms = user.permissions;
    } else if (typeof user.permissions === 'string') {
      try { parsedPerms = JSON.parse(user.permissions); } catch { parsedPerms = []; }
    } else {
      parsedPerms = DEFAULT_ROLE_PERMISSIONS[user.role] || [];
    }
    setEditForm({
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      phone_number: user.phone_number || '',
      role: user.role || 'user',
      status: user.status || 'active',
      timezone: user.timezone || 'UTC',
      two_factor_enabled: Boolean(user.two_factor_enabled),
      permissions: parsedPerms,
    });
    setIsEditModalOpen(true);
  };

  // ── Table row action proxies ──────────────────────────────────────────────
  const handleTableEdit = (row) => {
    const u = users.find((x) => String(x.id) === row.rowId);
    if (!u) return;
    if (!isSuperAdmin) {
      showFeedback('alert.warning', { title: 'Not allowed', message: 'Only super admins can edit users.' });
      return;
    }
    handleOpenEdit(u);
  };

  const handleTableDelete = (row) => {
    const rowId = String(row?.rowId || row?.id || '').trim();
    const u = users.find((x) => String(x.id) === rowId);
    if (!u) {
      setError('Could not find that user in the list. Refresh and try again.');
      return;
    }
    if (!isSuperAdmin) {
      showFeedback('alert.warning', { title: 'Not allowed', message: 'Only super admins can delete users.' });
      return;
    }
    handleDeleteUser(u);
  };

  // ── Create user ───────────────────────────────────────────────────────────
  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const payload = { ...createForm, phone_number: createForm.phone_number.trim() || null };
      await apiClient.post('/users', payload);
      setSuccessMsg(`User ${createForm.email} created successfully.`);
      setIsCreateModalOpen(false);
      setCreateForm({
        first_name: '', last_name: '', email: '', phone_number: '', password: '',
        role: 'user', status: 'active', timezone: 'UTC', two_factor_enabled: false,
        permissions: DEFAULT_ROLE_PERMISSIONS.user || [],
      });
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create user');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Edit user ─────────────────────────────────────────────────────────────
  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;
    try {
      setSubmitting(true);
      const payload = {
        first_name: editForm.first_name,
        last_name: editForm.last_name,
        phone_number: editForm.phone_number.trim() || null,
        role: editForm.role,
        status: editForm.status,
        timezone: editForm.timezone,
        permissions: editForm.permissions,
      };
      await apiClient.put(`/users/${selectedUser.id}`, payload);
      setSuccessMsg(`User ${selectedUser.email} updated successfully.`);
      setIsEditModalOpen(false);
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update user');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Disable 2FA ───────────────────────────────────────────────────────────
  const handleDisable2FA = async (userId, userEmail) => {
    const ok = await confirm({
      title: 'Disable 2FA?',
      message: `Disable two-factor authentication for ${userEmail}?`,
      tertiary: 'They can sign in with just their password until they set 2FA up again.',
      confirmLabel: 'Disable 2FA',
      destructive: true,
    });
    if (!ok) return;
    try {
      await apiClient.post(`/users/${userId}/disable-2fa`);
      setSuccessMsg(`2FA has been disabled for ${userEmail}.`);
      if (selectedUser && selectedUser.id === userId) {
        setSelectedUser({ ...selectedUser, two_factor_enabled: false });
        setEditForm((prev) => ({ ...prev, two_factor_enabled: false }));
      }
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to disable 2FA');
    }
  };

  // ── Delete user (single row — confirm here) ───────────────────────────────
  const handleDeleteUser = async (user) => {
    if (user.is_primary) {
      showFeedback('alert.warning', {
        title: 'Account protected',
        message: 'The Primary Super Admin account is protected and cannot be deleted.',
      });
      return;
    }
    if (String(user.id) === String(currentUser.id)) {
      showFeedback('alert.warning', {
        title: 'Not allowed',
        message: 'You cannot delete your own account.',
      });
      return;
    }
    const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ');
    const ok = await confirm({
      title: 'Delete user?',
      message: `Permanently delete ${fullName ? `${fullName} (${user.email})` : user.email}?`,
      confirmLabel: 'Delete user',
      destructive: true,
    });
    if (!ok) return;
    await deleteUsersByIds([String(user.id)], { closeEdit: true });
  };

  /**
   * Persist deletes for one or many user ids (API). Used by single-row after confirm
   * and by bulk delete after the table’s BulkDeleteModal confirm.
   */
  const deleteUsersByIds = async (rowIds, { closeEdit = false } = {}) => {
    const ids = [...new Set((Array.isArray(rowIds) ? rowIds : [rowIds]).map(String).filter(Boolean))];
    if (!ids.length) return;

    const selfId = String(currentUser?.id || '');
    const targets = [];
    let skipped = 0;
    ids.forEach((id) => {
      const u = users.find((x) => String(x.id) === id);
      if (!u) {
        skipped += 1;
        return;
      }
      if (u.is_primary || (selfId && String(u.id) === selfId)) {
        skipped += 1;
        return;
      }
      targets.push(u);
    });

    if (!targets.length) {
      setError(
        skipped
          ? 'Nothing deleted — selected users are protected (Primary / your own account) or missing.'
          : 'No users to delete.',
      );
      await fetchUsers();
      return;
    }

    const DELETE_CONCURRENCY = 6;
    const deletedIds = [];
    const failures = [];
    for (let i = 0; i < targets.length; i += DELETE_CONCURRENCY) {
      const slice = targets.slice(i, i + DELETE_CONCURRENCY);
      await Promise.all(
        slice.map(async (u) => {
          try {
            await apiClient.delete(`/users/${encodeURIComponent(u.id)}`);
            deletedIds.push(String(u.id));
          } catch (err) {
            failures.push(err.response?.data?.message || err.message || u.email || 'Delete failed');
          }
        }),
      );
    }

    if (deletedIds.length) {
      const gone = new Set(deletedIds);
      setUsersList((prev) => (Array.isArray(prev) ? prev.filter((u) => !gone.has(String(u.id))) : prev));
      if (closeEdit && isEditModalOpen) setIsEditModalOpen(false);
      setSuccessMsg(
        deletedIds.length === 1
          ? 'User removed.'
          : `${deletedIds.length} users removed.${skipped ? ` (${skipped} skipped)` : ''}`,
      );
    }
    if (failures.length) {
      setError(failures[0] + (failures.length > 1 ? ` (+${failures.length - 1} more)` : ''));
    } else if (!deletedIds.length && skipped) {
      setError('Nothing deleted — selected users are protected or could not be removed.');
    }
    await invalidateUsersList();
    await fetchUsers();
  };

  /** Bulk delete from DynamicTable (BulkDeleteModal already confirmed). */
  const handleRowDelete = async (rowIds) => {
    if (!isSuperAdmin) {
      showFeedback('alert.warning', { title: 'Not allowed', message: 'Only super admins can delete users.' });
      await fetchUsers();
      return;
    }
    await deleteUsersByIds(rowIds);
  };

  /**
   * Mass Edit → PUT /users/:id (and tags endpoint when Tags is in the patch).
   * Table cells store display labels for role/status; map those back to API keys.
   */
  const handleBulkUpdate = async (items) => {
    if (!isSuperAdmin) {
      showFeedback('alert.warning', { title: 'Not allowed', message: 'Only super admins can mass-edit users.' });
      return;
    }
    if (!Array.isArray(items) || !items.length) return;

    const tagNameToId = new Map((tags || []).map((t) => [String(t.name), String(t.id)]));
    const UPDATE_CONCURRENCY = 6;
    let done = 0;
    const failures = [];

    for (let i = 0; i < items.length; i += UPDATE_CONCURRENCY) {
      const slice = items.slice(i, i + UPDATE_CONCURRENCY);
      await Promise.all(
        slice.map(async (item) => {
          const id = String(item.rowId || '');
          const u = users.find((x) => String(x.id) === id);
          if (!u) {
            failures.push('User not found');
            return;
          }
          if (u.is_primary && String(u.id) !== String(currentUser?.id)) {
            failures.push(`${u.email || id}: Primary Super Admin is protected`);
            return;
          }
          const raw = item.values && typeof item.values === 'object' ? item.values : {};
          const payload = {};
          if (raw.role !== undefined) {
            const label = String(raw.role);
            payload.role = ROLE_VALUE_FROM_LABEL[label] || label;
          }
          if (raw.status !== undefined) {
            const label = String(raw.status);
            payload.status = STATUS_VALUE_FROM_LABEL[label] || label;
          }
          if (raw.timezone !== undefined) payload.timezone = String(raw.timezone || 'UTC');
          if (raw.user_code !== undefined) payload.user_code = String(raw.user_code || '').trim() || null;
          if (raw.phone_number !== undefined) {
            payload.phone_number = String(raw.phone_number || '').trim() || null;
          }

          try {
            if (Object.keys(payload).length) {
              await apiClient.put(`/users/${encodeURIComponent(id)}`, payload);
            }
            if (Object.prototype.hasOwnProperty.call(raw, 'tags')) {
              const names = Array.isArray(raw.tags)
                ? raw.tags.map(String)
                : String(raw.tags || '')
                    .split(/[,;|]/)
                    .map((s) => s.trim())
                    .filter(Boolean);
              const tagIds = [...new Set(names.map((n) => tagNameToId.get(n)).filter(Boolean))];
              await apiClient.put(`/users/${encodeURIComponent(id)}/tags`, { tagIds });
            }
            done += 1;
          } catch (err) {
            failures.push(
              err.response?.data?.message || err.message || `${u.email || id}: update failed`,
            );
          }
        }),
      );
    }

    if (done) setSuccessMsg(`${done} user${done === 1 ? '' : 's'} updated.`);
    if (failures.length) {
      setError(failures[0] + (failures.length > 1 ? ` (+${failures.length - 1} more)` : ''));
    }
    await invalidateUsersList();
    await fetchUsers();
  };

  // ── Bulk Import ───────────────────────────────────────────────────────────
  const handleImportUsersRows = useCallback(
    async (csvRows, handlers) => {
      const successMsg = await importUsersRows(csvRows, handlers, {
        activeTab,
        tags,
        groups,
        processedUsers,
        currentUser,
        tagIdByName,
        importScope,
        fetchGroups,
        invalidateUsersList,
      });
      setSuccessMsg(successMsg);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      invalidateUsersList,
      tagIdByName,
      processedUsers,
      currentUser?.id,
      activeTab,
      tags,
      groups,
      importScope.label,
      fetchGroups,
    ],
  );

  // ── Return ────────────────────────────────────────────────────────────────
  return {
    // Data
    users,
    tags,
    groups,
    loading,
    // Active tab
    activeTab,
    setActiveTab,
    // Stats
    showStats,
    toggleStats,
    totalUsers,
    superAdminCount,
    adminCount,
    twoFaEnabledCount,
    // Modal open states
    isCreateModalOpen,
    setIsCreateModalOpen,
    isEditModalOpen,
    setIsEditModalOpen,
    isBulkUploadModalOpen,
    setIsBulkUploadModalOpen,
    isTransferModalOpen,
    setIsTransferModalOpen,
    bulkImportJob,
    setBulkImportJob,
    submitting,
    // Forms
    createForm,
    setCreateForm,
    editForm,
    setEditForm,
    selectedUser,
    setSelectedUser,
    // Current user info
    currentUser,
    isSuperAdmin,
    isPrimaryAdmin,
    canDisable2FA,
    // Transfer Primary
    transferTargetUser,
    transferConfirmText,
    setTransferConfirmText,
    transferSubmitting,
    handleOpenTransferModal,
    handleTransferPrimarySubmit,
    // Groups
    groupModal,
    setGroupModal,
    groupSaving,
    groupError,
    handleSaveGroup,
    handleDeleteGroup,
    closeGroupModal,
    // Tags dialog
    tagsDialogOpen,
    setTagsDialogOpen,
    assignTagsUser,
    setAssignTagsUser,
    fetchTags,
    refreshUsers,
    // Access modal
    accessModalUser,
    setAccessModalUser,
    accessSaving,
    accessError,
    handleSaveAccess,
    // Processed data
    processedUsers,
    tableRows,
    importScope,
    userImportExistingRows,
    userColumns,
    userImportColumns,
    userImportMatchKeys,
    tagById,
    // Table layout / features
    isDarkMode,
    layoutReady,
    layoutPrefs,
    layoutEpoch,
    hasUserLayoutOverride,
    canSaveLayoutAsDefault,
    onLayoutPrefsChange,
    onSaveLayoutAsDefault,
    onResetLayoutToDefault,
    canConfigure,
    portalFeatures,
    // CRUD handlers
    fetchUsers,
    handleOpenEdit,
    handleTableEdit,
    handleTableDelete,
    handleRowDelete,
    handleBulkUpdate,
    handleCreateSubmit,
    handleEditSubmit,
    handleDisable2FA,
    handleDeleteUser,
    handleImportUsersRows,
    // Toast helpers (needed for DynamicTable layout callbacks)
    setSuccessMsg,
    setError,
  };
}
