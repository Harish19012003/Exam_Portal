import React, { useMemo, useState } from 'react';
import { ArrowLeft, Globe, Pencil, Search, ShieldCheck, Users } from 'lucide-react';
import { Button } from '../../components/Button';
import { InfoTip } from '../../components/PageHeading';
import { useAccess } from '../../hooks/useAccess';
import { useSignedInAccess } from '../../hooks/useUsersQuery';
import { PermissionSetEditor, cleanPermissionSet } from './PermissionSetEditor';
import { SignedInPagesModal } from './SignedInPagesModal';
import { UserGroupMemberList } from './UserGroupMemberList';
import { ROLE_LABELS } from './usersPageHelpers';
import './UserGroups.css';

const ROLE_ORDER = { super_admin: 0, admin: 1, global_admin: 1, user: 2 };

const userName = (u) => `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email || '';

const firstTagName = (user, tagById) =>
  (user.tag_ids || [])
    .map((id) => tagById.get(String(id))?.name || '')
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))[0] || '';

const sortMembers = (list, mode, tagById) => {
  const next = [...list];
  next.sort((a, b) => {
    const byName = userName(a).localeCompare(userName(b)) || String(a.email || '').localeCompare(String(b.email || ''));
    if (mode === 'name_desc') return userName(b).localeCompare(userName(a)) || String(b.email || '').localeCompare(String(a.email || ''));
    if (mode === 'email') return String(a.email || '').localeCompare(String(b.email || '')) || byName;
    if (mode === 'role') {
      const roleDiff = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
      return roleDiff || byName;
    }
    if (mode === 'tag') {
      const tagA = firstTagName(a, tagById);
      const tagB = firstTagName(b, tagById);
      if (!tagA && tagB) return 1;
      if (tagA && !tagB) return -1;
      return tagA.localeCompare(tagB) || byName;
    }
    return byName;
  });
  return next;
};

/** Create / edit one group on the page: members and permissions in tabs. */
export const UserGroupPanel = ({ group, users, tags = [], saving, error, onSave, onDelete, onClose }) => {
  const [name, setName] = useState(group?.name || '');
  const [editingName, setEditingName] = useState(() => !group);
  const [members, setMembers] = useState(() => new Set((group?.userIds || []).map(String)));
  const [query, setQuery] = useState('');
  const [selectedTagIds, setSelectedTagIds] = useState(() => new Set());
  const [selectedRoleIds, setSelectedRoleIds] = useState(() => new Set());
  const [sort, setSort] = useState('name_asc');
  const [view, setView] = useState('members');
  const [permReady, setPermReady] = useState(false);
  const [permissions, setPermissions] = useState(() => group?.permissions || { pages: {}, tables: {} });
  const [signedInOpen, setSignedInOpen] = useState(false);
  const { isSuperAdmin } = useAccess();
  const signedInQuery = useSignedInAccess({ enabled: permReady });
  const signedInIds = useMemo(() => new Set(signedInQuery.data?.ids || []), [signedInQuery.data]);

  const tagById = useMemo(() => new Map(tags.map((tag) => [String(tag.id), tag])), [tags]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byTag = selectedTagIds.size === 0
      ? users
      : users.filter((u) => (u.tag_ids || []).some((id) => selectedTagIds.has(String(id))));
    const byRole = selectedRoleIds.size === 0
      ? byTag
      : byTag.filter((u) => selectedRoleIds.has(ROLE_LABELS[u.role] ? u.role : 'user'));
    const filtered = !q
      ? byRole
      : byRole.filter((u) => {
          const tagNames = (u.tag_ids || []).map((id) => tagById.get(String(id))?.name || '').join(' ');
          const role = ROLE_LABELS[u.role] || u.role || '';
          const label = `${u.first_name || ''} ${u.last_name || ''} ${u.email || ''} ${tagNames} ${role}`.toLowerCase();
          return label.includes(q);
        });
    return sortMembers(filtered, sort, tagById);
  }, [users, query, selectedTagIds, selectedRoleIds, tagById, sort]);

  const toggleTagFilter = (id) =>
    setSelectedTagIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const clearTagFilter = () => setSelectedTagIds(new Set());

  const toggleRoleFilter = (id) =>
    setSelectedRoleIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const clearRoleFilter = () => setSelectedRoleIds(new Set());

  const selectedUsers = useMemo(
    () => sortMembers(users.filter((u) => members.has(String(u.id))), sort, tagById),
    [users, members, sort, tagById],
  );

  const toggle = (id) =>
    setMembers((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const allShownSelected = shown.length > 0 && shown.every((u) => members.has(String(u.id)));
  const someShownSelected = shown.some((u) => members.has(String(u.id)));
  const toggleShown = () =>
    setMembers((prev) => {
      const next = new Set(prev);
      shown.forEach((u) => (allShownSelected ? next.delete(String(u.id)) : next.add(String(u.id))));
      return next;
    });

  const openView = (id) => {
    setView(id);
    if (id === 'permissions') setPermReady(true);
  };

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    onSave({ name: name.trim(), userIds: [...members], permissions: cleanPermissionSet(permissions) });
  };

  const tabs = (
    <div className="perm-tabs user-group-panel-tabs" role="tablist" aria-label="Group settings">
      {[
        ['members', `Members (${members.size})`, Users],
        ['permissions', 'Permissions', ShieldCheck],
      ].map(([id, label, Icon]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={view === id}
          aria-label={label}
          title={label}
          className={`perm-tab${view === id ? ' active' : ''}`}
          onClick={() => openView(id)}
        >
          <Icon size={16} aria-hidden="true" />
        </button>
      ))}
    </div>
  );

  return (
    <form
      className="user-group-panel"
      onSubmit={submit}
      aria-label={group ? `Edit group ${group.name}` : 'New group'}
    >
      <div className="user-group-panel-head">
        <button
          type="button"
          className="user-group-back"
          onClick={onClose}
          aria-label="Back to users"
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </button>
        <div className="user-group-title">
          {editingName ? (
            <div className="user-group-head-name">
              <label htmlFor="user-group-name">Group name</label>
              <input
                id="user-group-name"
                className="user-group-input"
                value={name}
                maxLength={40}
                autoFocus
                placeholder="e.g. Exam team"
                onChange={(e) => setName(e.target.value)}
                onBlur={() => {
                  if (name.trim()) setEditingName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    if (e.key === 'Escape' && group?.name && !name.trim()) setName(group.name);
                    if (e.key === 'Enter') e.preventDefault();
                    if (name.trim() || group?.name) setEditingName(false);
                  }
                }}
              />
            </div>
          ) : (
            <>
              <h2>{name.trim() || (group ? group.name : 'New group')}</h2>
              <button
                type="button"
                className="user-group-name-edit"
                onClick={() => setEditingName(true)}
                aria-label="Edit group name"
                title="Edit group name"
              >
                <Pencil size={14} aria-hidden="true" />
              </button>
            </>
          )}
          <InfoTip title="How group access works" className="user-group-info">
            Choose an access level for each area. Use Fine-tune to protect columns or limit rows. Someone in several
            groups gets everything those groups allow together; Super Admins always have full access.
          </InfoTip>
        </div>
        {view === 'members' && (
          <label className="user-group-search user-group-head-search" htmlFor="user-group-search">
            <Search size={15} aria-hidden="true" />
            <input
              id="user-group-search"
              type="search"
              value={query}
              placeholder="Search by name, email, or tag"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        )}
        <button
          type="button"
          className="user-group-signed-in-btn"
          onClick={() => setSignedInOpen(true)}
          title="Pages every signed-in user can view"
          aria-label="Pages for all signed-in users"
        >
          <Globe size={15} aria-hidden="true" />
          <span className="label">All signed-in</span>
        </button>
        {tabs}
      </div>
      <SignedInPagesModal open={signedInOpen} onClose={() => setSignedInOpen(false)} canEdit={isSuperAdmin} />

      <div className={`user-group-panel-body${view === 'members' ? ' is-members' : view === 'permissions' ? ' is-permissions' : ''}`}>
        <div className="user-group-panel-view" hidden={view !== 'permissions'}>
          {permReady ? (
            <PermissionSetEditor value={permissions} onChange={setPermissions} mode="group" disabled={saving} signedInIds={signedInIds} />
          ) : null}
        </div>

        <div className="user-group-panel-view" hidden={view !== 'members'}>
          {selectedUsers.length > 0 && (
            <div className="user-group-selected-chips" aria-label="Selected members">
              {selectedUsers.slice(0, 8).map((u) => {
                const id = String(u.id);
                const label = `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email;
                return (
                  <button
                    key={id}
                    type="button"
                    className="user-group-chip"
                    onClick={() => toggle(id)}
                    aria-label={`Remove ${label}`}
                  >
                    <span>{label}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                );
              })}
              {selectedUsers.length > 8 && (
                <span className="user-group-chip-more">+{selectedUsers.length - 8} more</span>
              )}
            </div>
          )}

          <div className="user-group-members-layout">
            <section className="user-group-picker" aria-label="Available users">
              <UserGroupMemberList
                users={shown}
                members={members}
                tags={tags}
                tagById={tagById}
                selectedTagIds={selectedTagIds}
                onToggleTag={toggleTagFilter}
                onClearTags={clearTagFilter}
                selectedRoleIds={selectedRoleIds}
                onToggleRole={toggleRoleFilter}
                onClearRoles={clearRoleFilter}
                query={query}
                sort={sort}
                onSort={setSort}
                allShownSelected={allShownSelected}
                someShownSelected={someShownSelected}
                onToggleShown={toggleShown}
                onToggle={toggle}
              />
            </section>

            <aside className="user-group-selected" aria-label="Selected members">
              <div className="user-group-selected-head">
                <div>
                  <strong>Selected</strong>
                  <span>{members.size}</span>
                </div>
                {members.size > 0 && (
                  <button type="button" className="user-group-clear" onClick={() => setMembers(new Set())}>
                    Clear
                  </button>
                )}
              </div>
              <UserGroupMemberList
                users={selectedUsers}
                members={members}
                tagById={tagById}
                mode="selected"
                onToggle={toggle}
                emptyLabel="No members yet. Search the list and add people to this group."
              />
            </aside>
          </div>
        </div>

        {error ? <p className="user-group-error" role="alert">{error}</p> : null}
      </div>

      <div className="user-group-panel-foot">
        {group ? (
          <Button variant="ghost" onClick={onDelete} disabled={saving}>Delete group</Button>
        ) : (
          <span className="user-group-foot-hint">
            {name.trim() ? 'Save to create this group.' : 'A group name is required.'}
          </span>
        )}
        <div className="user-group-panel-actions">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!name.trim() || saving}>
            {saving ? 'Saving…' : group ? 'Save group' : 'Create group'}
          </Button>
        </div>
      </div>
    </form>
  );
};
