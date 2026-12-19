import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Search, ShieldCheck, Users } from 'lucide-react';
import { Button } from '../../components/Button';
import { InfoTip } from '../../components/PageHeading';
import { PermissionSetEditor, cleanPermissionSet } from './PermissionSetEditor';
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
export const UserGroupPanel = ({ group, users, tags = [], saving, error, onSave, onDelete, onClose, tabsSlot = null }) => {
  const [name, setName] = useState(group?.name || '');
  const [members, setMembers] = useState(() => new Set((group?.userIds || []).map(String)));
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('name_asc');
  const [view, setView] = useState('members');
  const [permReady, setPermReady] = useState(false);
  const [permissions, setPermissions] = useState(() => group?.permissions || { pages: {}, tables: {} });

  const tagById = useMemo(() => new Map(tags.map((tag) => [String(tag.id), tag])), [tags]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = !q
      ? users
      : users.filter((u) => {
          const tagNames = (u.tag_ids || []).map((id) => tagById.get(String(id))?.name || '').join(' ');
          const role = ROLE_LABELS[u.role] || u.role || '';
          const label = `${u.first_name || ''} ${u.last_name || ''} ${u.email || ''} ${tagNames} ${role}`.toLowerCase();
          return label.includes(q);
        });
    return sortMembers(filtered, sort, tagById);
  }, [users, query, tagById, sort]);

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
        ['members', `Members (${members.size})`, Users, members.size],
        ['permissions', 'Permissions', ShieldCheck, null],
      ].map(([id, label, Icon, count]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={view === id}
          aria-label={label}
          className={`perm-tab${view === id ? ' active' : ''}`}
          onClick={() => openView(id)}
        >
          <Icon size={16} aria-hidden="true" />
          <span>{label}</span>
          {count !== null && <em className="user-group-tab-count">{count}</em>}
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
          <span>Users</span>
        </button>
        <div className="user-group-title">
          <h2>{group ? `Edit ${group.name}` : 'New group'}</h2>
          <InfoTip title="How group access works" className="user-group-info">
            Choose an access level for each area. Use Fine-tune to protect columns or limit rows. Someone in several
            groups gets everything those groups allow together; Super Admins always have full access.
          </InfoTip>
        </div>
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
          />
        </div>
        {!tabsSlot && tabs}
      </div>
      {tabsSlot ? createPortal(tabs, tabsSlot) : null}

      <div className={`user-group-panel-body${view === 'members' ? ' is-members' : view === 'permissions' ? ' is-permissions' : ''}`}>
        {view === 'members' && (
          <div className="user-group-name-row has-search">
            <label className="user-group-search" htmlFor="user-group-search">
              <Search size={15} aria-hidden="true" />
              <input
                id="user-group-search"
                type="search"
                value={query}
                placeholder="Search by name, email, or tag"
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          </div>
        )}

        <div className="user-group-panel-view" hidden={view !== 'permissions'}>
          {permReady ? (
            <PermissionSetEditor value={permissions} onChange={setPermissions} mode="group" disabled={saving} />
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
                tagById={tagById}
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
