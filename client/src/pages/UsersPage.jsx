import React, { useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { UserGroupTabs } from './users/UserGroupTabs';
import { UserGroupPanel } from './users/UserGroupPanel';
import { UserAccessModal } from './users/UserAccessModal';
import { AssignTagsDialog, ManageTagsDialog } from './users/UserTagDialogs';
import { PageHeading, PageShell } from '../components/PageHeading';
import { DynamicTable, TableSkeleton } from '../components/DynamicTable';
import { ImportDataModal } from '../components/DynamicTable/components/ImportDataModal';
import { withPortalFeatureLocks } from '../hooks/usePortalTableFeatures';
import { TABLE_IDS } from '../constants/tableIds';
import { useUsersPageState } from './users/useUsersPageState';
import { UserCreateModal } from './users/UserCreateModal';
import { UserEditModal } from './users/UserEditModal';
import { UserTransferModal } from './users/UserTransferModal';
import { UserStatsGrid } from './users/UserStatsGrid';
import {
  Tag,
  Eye,
  EyeOff,
  Plus,
  Loader2,
  ShieldOff,
  Zap,
} from 'lucide-react';
import './ExamsPage.css';
import './UsersPage.css';

export const UsersPage = ({ embedded = false, actionsSlot = null }) => {
  const {
    // data
    users, tags, groups, loading,
    // tab
    activeTab, setActiveTab,
    // stats
    showStats, toggleStats,
    totalUsers, superAdminCount, adminCount, twoFaEnabledCount,
    // modal states
    isCreateModalOpen, setIsCreateModalOpen,
    isEditModalOpen, setIsEditModalOpen,
    isBulkUploadModalOpen, setIsBulkUploadModalOpen,
    isTransferModalOpen, setIsTransferModalOpen,
    bulkImportJob, setBulkImportJob,
    submitting,
    // forms
    createForm, setCreateForm,
    editForm, setEditForm,
    selectedUser,
    // current user
    isSuperAdmin, isPrimaryAdmin, canDisable2FA,
    // transfer primary
    transferTargetUser,
    transferConfirmText, setTransferConfirmText,
    transferSubmitting,
    handleOpenTransferModal, handleTransferPrimarySubmit,
    // groups
    groupModal, setGroupModal, groupSaving, groupError,
    handleSaveGroup, handleDeleteGroup, closeGroupModal,
    // tags dialog
    tagsDialogOpen, setTagsDialogOpen,
    assignTagsUser, setAssignTagsUser,
    fetchTags, refreshUsers,
    // access modal
    accessModalUser, setAccessModalUser, accessSaving, accessError,
    handleSaveAccess,
    // processed data
    tableRows, importScope, userImportExistingRows,
    userColumns, userImportColumns, userImportMatchKeys,
    // table layout / features
    isDarkMode, layoutReady, layoutPrefs, layoutEpoch,
    hasUserLayoutOverride, canSaveLayoutAsDefault,
    onLayoutPrefsChange, onSaveLayoutAsDefault, onResetLayoutToDefault,
    canConfigure, portalFeatures,
    // CRUD
    fetchUsers, handleOpenEdit,
    handleTableEdit, handleTableDelete, handleRowDelete, handleBulkUpdate,
    handleCreateSubmit, handleEditSubmit,
    handleDisable2FA, handleImportUsersRows,
    // toasts
    setSuccessMsg, setError,
  } = useUsersPageState();

  // ── Row actions (JSX → stays in this file) ────────────────────────────────
  const userActionsRef = useRef(() => null);
  userActionsRef.current = (row) => {
    const u = users.find((x) => String(x.id) === row.rowId);
    if (!u) return null;
    const showTransfer =
      isPrimaryAdmin && !u.is_primary && u.role === 'super_admin' && u.status === 'active';
    const showDisable2FABtn = Boolean(u.two_factor_enabled) && canDisable2FA;
    const showTags = isSuperAdmin;
    if (!showTransfer && !showDisable2FABtn && !showTags) return null;
    return (
      <>
        {showTags && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setAssignTagsUser(u); }}
            className="p-1 rounded-lg transition-colors text-gray-400 hover:text-indigo-500 hover:bg-indigo-50"
            aria-label="Assign tags"
            title="Assign tags"
          >
            <Tag className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        {showDisable2FABtn && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); handleDisable2FA(u.id, u.email); }}
            className="p-1 rounded-lg transition-colors text-gray-400 hover:text-rose-500 hover:bg-rose-50"
            aria-label="Disable 2FA"
            title="Disable 2FA for this user"
          >
            <ShieldOff className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        {showTransfer && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); handleOpenTransferModal(u); }}
            className="p-1 rounded-lg transition-colors text-gray-400 hover:text-amber-500 hover:bg-amber-50"
            aria-label="Transfer Primary Tag"
            title={`Transfer Primary Super Admin authority to ${u.first_name || u.email}`}
          >
            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </>
    );
  };

  // ── Table feature config ───────────────────────────────────────────────────
  const tableFeatures = useMemo(
    () =>
      withPortalFeatureLocks({
        ...portalFeatures.features,
        rowActions: {
          ...portalFeatures.features.rowActions,
          // Super admins always get built-in edit/delete. Drop Feature Builder edit/delete
          // custom buttons so they don't replace (and break) the real handlers.
          customButtons: (portalFeatures.features.rowActions?.customButtons || []).filter(
            (b) => b?.enabled && b.action !== 'edit' && b.action !== 'delete',
          ),
          showEdit: isSuperAdmin,
          showDelete: isSuperAdmin,
          showExplore: false,
          showDuplicate: false,
          showRecordSidebar: false,
          renderCustomActions: (row) => userActionsRef.current(row),
        },
      }),
    // userActionsRef always holds the latest handlers
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [portalFeatures.features, isSuperAdmin, isPrimaryAdmin, canDisable2FA],
  );

  // ── Header action bar (Groups / Tags / Add / Stats toggle) ────────────────
  const userActions = (
    <div className="users-header-actions">
      <UserGroupTabs
        users={users}
        groups={groups}
        tags={tags}
        value={activeTab}
        onChange={(tab) => {
          if (groupModal) closeGroupModal();
          setActiveTab(tab);
        }}
        onCreate={isSuperAdmin && !groupModal ? () => setGroupModal({ group: null }) : undefined}
        onEdit={isSuperAdmin && !groupModal ? (group) => setGroupModal({ group }) : undefined}
      />
      {isSuperAdmin && (
        <>
          <button
            type="button"
            className="bulk-upload-trigger-btn"
            onClick={() => setTagsDialogOpen(true)}
            title="Manage tags"
            aria-label="Manage tags"
          >
            <Tag size={18} />
          </button>
          <button
            type="button"
            className="add-user-btn"
            onClick={() => setIsCreateModalOpen(true)}
            title="Add New User"
            aria-label="Add New User"
          >
            <Plus size={18} />
          </button>
        </>
      )}
      <button
        type="button"
        className={`toggle-stats-btn ${!showStats ? 'hidden-stats' : ''}`}
        onClick={toggleStats}
        title={showStats ? 'Hide summary labels' : 'Show summary labels'}
        aria-label={showStats ? 'Hide summary labels' : 'Show summary labels'}
        aria-pressed={showStats}
      >
        {showStats ? <Eye size={18} /> : <EyeOff size={18} />}
      </button>
    </div>
  );

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <PageShell className={`users-page ${embedded ? 'embedded' : 'tables-page--dynamic'}`}>
      {/* Page heading (non-embedded only) */}
      {!embedded && (
        <PageHeading
          title="User & Role Governance"
          info="Manage portal accounts, assign role-based access control, configure granular permissions, and audit last activity."
        />
      )}

      {/* Modals triggered from outside the table */}
      {tagsDialogOpen && (
        <ManageTagsDialog
          tags={tags}
          onClose={() => setTagsDialogOpen(false)}
          onChanged={async () => { await fetchTags(); await refreshUsers(); }}
        />
      )}
      {assignTagsUser && (
        <AssignTagsDialog
          user={assignTagsUser}
          tags={tags}
          onClose={() => setAssignTagsUser(null)}
          onSaved={refreshUsers}
          onTagsChanged={fetchTags}
        />
      )}
      {accessModalUser && (
        <UserAccessModal
          user={accessModalUser}
          groups={groups}
          saving={accessSaving}
          error={accessError}
          onSave={handleSaveAccess}
          onClose={() => { setAccessModalUser(null); }}
        />
      )}

      {/* Action bar: in Settings embed it goes into the section-dropdown portal; otherwise inline */}
      {embedded && actionsSlot ? (
        groupModal ? null : createPortal(userActions, actionsSlot)
      ) : groupModal ? null : (
        <div className="users-controls" style={{ justifyContent: 'flex-end' }}>
          {userActions}
        </div>
      )}

      {/* Stats summary cards (togglable) */}
      {showStats && !groupModal && (
        <UserStatsGrid
          totalUsers={totalUsers}
          superAdminCount={superAdminCount}
          adminCount={adminCount}
          twoFaEnabledCount={twoFaEnabledCount}
        />
      )}

      {/* Users table, or the in-page group editor */}
      <div
        style={
          embedded
            ? { flex: '1 1 0', minHeight: 420, display: 'flex', flexDirection: 'column', minWidth: 0 }
            : { height: 'min(760px, calc(100vh - 340px))', minHeight: 420, display: 'flex', flexDirection: 'column', minWidth: 0 }
        }
      >
        <div
          className="users-table-shell"
          hidden={Boolean(groupModal)}
          style={{
            display: groupModal ? 'none' : 'flex',
            flex: '1 1 0',
            minHeight: 0,
            minWidth: 0,
            flexDirection: 'column',
          }}
        >
        {loading || !layoutReady || !portalFeatures.ready ? (
          <TableSkeleton isDarkMode={isDarkMode} columns={6} />
        ) : (
          <DynamicTable
            key={`users_layout_${layoutEpoch}`}
            tableId={TABLE_IDS.USERS}
            shareState={false}
            initialColumns={userColumns}
            initialRows={tableRows}
            layoutPrefs={layoutPrefs}
            onLayoutPrefsChange={onLayoutPrefsChange}
            canSaveLayoutAsDefault={canSaveLayoutAsDefault}
            hasUserLayoutOverride={hasUserLayoutOverride}
            onSaveLayoutAsDefault={
              canSaveLayoutAsDefault
                ? async (prefs) => {
                    const result = await onSaveLayoutAsDefault?.(prefs);
                    if (result?.message) (result.ok ? setSuccessMsg : setError)(result.message);
                  }
                : undefined
            }
            onResetLayoutToDefault={
              hasUserLayoutOverride
                ? async () => {
                    const result = await onResetLayoutToDefault?.();
                    if (result?.message) (result.ok ? setSuccessMsg : setError)(result.message);
                  }
                : undefined
            }
            onRefresh={fetchUsers}
            isDarkMode={isDarkMode}
            usePortalFeatures
            onEditRow={handleTableEdit}
            onDeleteRowRequest={handleTableDelete}
            onRowDelete={isSuperAdmin ? handleRowDelete : undefined}
            onBulkUpdate={isSuperAdmin ? handleBulkUpdate : undefined}
            onImportRows={isSuperAdmin ? handleImportUsersRows : undefined}
            importModalColumns={userImportColumns}
            importMatchKeys={userImportMatchKeys}
            importDefaultMatchKey="email"
            importExistingRows={userImportExistingRows}
            importAllowReplaceAll
            importScopeLabel={importScope.label}
            importScopeHint={importScope.hint}
            importScopeHelp={
              activeTab.startsWith('tag:')
                ? 'New users in this tag get the tag applied automatically.'
                : activeTab.startsWith('group:')
                  ? 'New users are added as members of this group after import.'
                  : activeTab.startsWith('role:')
                    ? 'New users default to this role when Role is left blank.'
                    : undefined
            }
            enableFeatureBuilder={canConfigure}
            onFeaturesChange={canConfigure ? portalFeatures.onChange : undefined}
            onSaveFeatures={canConfigure ? portalFeatures.save : undefined}
            isSavingFeatures={portalFeatures.saving}
            featuresDirty={portalFeatures.dirty}
            features={tableFeatures}
          />
        )}
        </div>
        {groupModal && (
          <UserGroupPanel
            key={groupModal.group?.id || 'new'}
            group={groupModal.group}
            users={users}
            tags={tags}
            saving={groupSaving}
            error={groupError}
            onSave={handleSaveGroup}
            onDelete={handleDeleteGroup}
            onClose={closeGroupModal}
            tabsSlot={embedded ? actionsSlot : null}
          />
        )}
      </div>

      {/* 1. Create user modal */}
      {isCreateModalOpen && (
        <UserCreateModal
          createForm={createForm}
          setCreateForm={setCreateForm}
          submitting={submitting}
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={handleCreateSubmit}
        />
      )}

      {/* 2. Edit user modal */}
      {isEditModalOpen && selectedUser && (
        <UserEditModal
          selectedUser={selectedUser}
          editForm={editForm}
          setEditForm={setEditForm}
          submitting={submitting}
          isSuperAdmin={isSuperAdmin}
          isPrimaryAdmin={isPrimaryAdmin}
          canDisable2FA={canDisable2FA}
          onClose={() => setIsEditModalOpen(false)}
          onSubmit={handleEditSubmit}
          onDisable2FA={handleDisable2FA}
          onOpenTransfer={handleOpenTransferModal}
          onOpenAccess={(u) => { setAccessModalUser(u); }}
        />
      )}

      {/* 3. Bulk Import modal */}
      {isBulkUploadModalOpen && (
        <ImportDataModal
          columns={userImportColumns}
          visibleKeys={userImportColumns.map((c) => c.key)}
          isDarkMode={isDarkMode}
          title="Bulk Import"
          subtitle="Upload CSV, Excel, or JSON — or paste table data to add or update users. Tags: comma-separated names."
          draftKey={`${TABLE_IDS.USERS}:import:v2`}
          matchKeyOptions={userImportMatchKeys}
          defaultMatchKey="email"
          existingRows={userImportExistingRows}
          allowReplaceAll
          scopeLabel={importScope.label}
          scopeHint={importScope.hint}
          scopeHelp={
            activeTab.startsWith('tag:')
              ? 'New users in this tag get the tag applied automatically.'
              : activeTab.startsWith('group:')
                ? 'New users are added as members of this group after import.'
                : activeTab.startsWith('role:')
                  ? 'New users default to this role when Role is left blank.'
                  : undefined
          }
          onClose={() => setIsBulkUploadModalOpen(false)}
          onMinimize={({ done, total, mode }) => {
            setBulkImportJob({
              done, total,
              label:
                mode === 'update' ? 'Updating users'
                : mode === 'replace' ? 'Replacing users'
                : mode === 'upsert' ? 'Upserting users'
                : 'Importing users',
            });
          }}
          onImportProgress={(done, total) => {
            setBulkImportJob((prev) => (prev ? { ...prev, done, total } : prev));
          }}
          onImport={async (rows, handlers) => {
            try {
              await handleImportUsersRows(rows, handlers);
            } catch (err) {
              setError(err?.message || err?.response?.data?.message || 'Bulk import failed');
              throw err;
            } finally {
              setBulkImportJob(null);
            }
          }}
        />
      )}

      {/* Floating bulk-import progress chip (after Minimize) */}
      {bulkImportJob &&
        createPortal(
          <div
            className={`fixed bottom-4 right-4 z-[10001] flex max-w-[min(360px,92vw)] items-center gap-3 rounded-2xl border px-4 py-3 shadow-2xl
              ${isDarkMode ? 'border-gray-600 bg-[#0f1c18] text-gray-100' : 'border-gray-200 bg-white text-gray-900'}`}
            role="status"
            aria-live="polite"
          >
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#13C296]" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{bulkImportJob.label}…</p>
              <p className={`text-[12px] tabular-nums ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>
                {(bulkImportJob.done || 0).toLocaleString()} / {(bulkImportJob.total || 0).toLocaleString()}
              </p>
              <div className={`mt-1.5 h-1.5 overflow-hidden rounded-full ${isDarkMode ? 'bg-white/10' : 'bg-gray-100'}`}>
                <div
                  className="h-full rounded-full bg-[#13C296] transition-[width] duration-300"
                  style={{
                    width: `${
                      bulkImportJob.total
                        ? Math.min(100, Math.round((100 * (bulkImportJob.done || 0)) / bulkImportJob.total))
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* 4. Transfer Primary confirmation modal */}
      {isTransferModalOpen && transferTargetUser && (
        <UserTransferModal
          targetUser={transferTargetUser}
          confirmText={transferConfirmText}
          onConfirmTextChange={setTransferConfirmText}
          submitting={transferSubmitting}
          onClose={() => setIsTransferModalOpen(false)}
          onSubmit={handleTransferPrimarySubmit}
        />
      )}
    </PageShell>
  );
};
