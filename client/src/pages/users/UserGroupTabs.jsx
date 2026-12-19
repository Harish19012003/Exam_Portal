import React, { useMemo } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { SearchableSelect } from '../exams/SearchableSelect';
import './UserGroups.css';

export const ROLE_TABS = [
  { id: 'role:super_admin', label: 'Super Admin' },
  { id: 'role:admin', label: 'Admin' },
  { id: 'role:user', label: 'Standard User' },
];

/** All / role / tag / custom group tabs. `value` is 'all' | 'role:<role>' | 'tag:<id>' | 'group:<id>'. */
export const UserGroupTabs = ({ users, groups, tags = [], value, onChange, onCreate, onEdit }) => {
  const counts = useMemo(() => {
    const byRole = {};
    const byTag = {};
    users.forEach((u) => {
      byRole[u.role] = (byRole[u.role] || 0) + 1;
      (u.tag_ids || []).forEach((id) => {
        const key = String(id);
        byTag[key] = (byTag[key] || 0) + 1;
      });
    });
    const ids = new Set(users.map((u) => String(u.id)));
    return {
      all: users.length,
      role: (r) => byRole[r] || 0,
      tag: (t) => byTag[String(t.id)] || 0,
      group: (g) => g.userIds.filter((id) => ids.has(String(id))).length,
    };
  }, [users, groups, tags]);

  const options = [
    { value: 'all', label: `All (${counts.all})` },
    ...ROLE_TABS.map((t) => ({ value: t.id, label: `${t.label} (${counts.role(t.id.slice(5))})` })),
    ...tags.map((t) => ({ value: `tag:${t.id}`, label: `${t.name} (${counts.tag(t)})` })),
    ...groups.map((g) => ({ value: `group:${g.id}`, label: `${g.name} (${counts.group(g)})` })),
  ];
  const activeGroup = value.startsWith('group:') ? groups.find((g) => `group:${g.id}` === value) : null;

  return (
    <div className="user-group-tabs" aria-label="User groups">
      <div className="user-group-select">
        <SearchableSelect
          ariaLabel="User group"
          value={value}
          options={options}
          onChange={onChange}
          searchThreshold={8}
          portal
        />
      </div>
      {onEdit && activeGroup && (
        <button
          type="button"
          className="user-group-tab user-group-edit-btn"
          title={`Edit ${activeGroup.name}`}
          aria-label={`Edit group ${activeGroup.name}`}
          onClick={() => onEdit(activeGroup)}
        >
          <Pencil size={14} />
          <span>Edit</span>
        </button>
      )}
      {onCreate && (
        <button type="button" className="user-group-tab user-group-add" onClick={onCreate}>
          <Plus size={14} />
          <span>New group</span>
        </button>
      )}
    </div>
  );
};
