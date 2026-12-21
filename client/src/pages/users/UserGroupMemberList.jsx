import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpDown, Check, ListFilter, X } from 'lucide-react';
import { TagChip } from './UserTagDialogs';
import { ROLE_LABELS } from './usersPageHelpers';
import { avatarColor, getInitials } from '../../components/DynamicTable/utils';
import './UserTags.css';

const PAGE_SIZE = 40;

const userName = (u) => `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email;

const userTags = (user, tagById) =>
  (user.tag_ids || []).map((id) => tagById.get(String(id))).filter(Boolean);

/** Table-style checkbox: same rounded box and green check as User Management rows. */
const GroupCheck = ({ checked, indeterminate = false, onChange, label }) => {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate) && !checked;
  }, [checked, indeterminate]);

  return (
    <span className={`user-group-check${checked || indeterminate ? ' is-on' : ''}${indeterminate && !checked ? ' is-mixed' : ''}`}>
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        onChange={onChange}
        aria-label={label}
      />
      <span className="user-group-check-box" aria-hidden="true">
        {indeterminate && !checked ? (
          <svg viewBox="0 0 10 10" fill="none">
            <line x1="2" y1="5" x2="8" y2="5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        ) : checked ? (
          <svg viewBox="0 0 10 10" fill="none">
            <polyline points="1.5,5 4,7.5 8.5,2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : null}
      </span>
    </span>
  );
};

const SORT_OPTIONS = [
  ['name_asc', 'Name A–Z'],
  ['name_desc', 'Name Z–A'],
  ['email', 'Email'],
  ['role', 'Role'],
  ['tag', 'Tag'],
];

const roleKey = (user) => (ROLE_LABELS[user.role] ? user.role : 'user');

const MemberIdentity = ({ user, tagById }) => {
  const tags = userTags(user, tagById);
  const shown = tags.slice(0, 2);
  const role = roleKey(user);
  const name = userName(user);
  return (
    <>
      <span
        className="user-group-member-avatar"
        style={{ backgroundColor: avatarColor(name) }}
        aria-hidden="true"
      >
        {getInitials(name)}
      </span>
      <span className="user-group-member-copy">
        <span className="user-group-member-name">
          <strong>{userName(user)}</strong>
          {shown.length > 0 && (
            <span className="user-group-member-tags">
              {shown.map((tag) => <TagChip key={tag.id} tag={tag} />)}
              {tags.length > 2 && <span className="user-group-member-tag-more">+{tags.length - 2}</span>}
            </span>
          )}
        </span>
        <span className="user-group-member-email">{user.email}</span>
      </span>
      <span className={`role-badge-pill user-group-member-role ${role}`}>
        {ROLE_LABELS[role]}
      </span>
    </>
  );
};

const MemberFilterPopover = ({
  tags,
  selectedTagIds,
  onToggleTag,
  onClearTags,
  selectedRoleIds,
  onToggleRole,
  onClearRoles,
}) => {
  const [open, setOpen] = useState(false);
  const [tagSearch, setTagSearch] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeCount = selectedTagIds.size + selectedRoleIds.size;
  const q = tagSearch.trim().toLowerCase();
  const visibleTags = q ? tags.filter((t) => (t.name || '').toLowerCase().includes(q)) : tags;
  const roles = Object.entries(ROLE_LABELS).map(([id, name]) => ({ id, name }));

  return (
    <div className="user-group-icon-pop" ref={wrapRef}>
      <button
        type="button"
        className={`user-group-icon-btn${activeCount > 0 ? ' is-active' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={activeCount > 0 ? `Filter members (${activeCount} active)` : 'Filter members'}
        title="Filter by tag or role"
        onClick={() => setOpen((prev) => !prev)}
      >
        <ListFilter size={15} aria-hidden="true" />
        {activeCount > 0 && <em className="user-group-icon-badge">{activeCount}</em>}
      </button>
      {open && (
        <div className="user-group-tag-menu user-group-filter-menu" role="dialog" aria-label="Filter by tag or role">
          {tags.length > 0 && (
            <div className="user-group-filter-section">
              <div className="user-group-filter-heading">
                <span>Tag</span>
                {selectedTagIds.size > 0 && (
                  <button type="button" className="user-group-tag-clear" onClick={onClearTags}>
                    Clear
                  </button>
                )}
              </div>
              {tags.length > 8 && (
                <input
                  type="search"
                  className="user-group-tag-search"
                  value={tagSearch}
                  placeholder="Search tags"
                  onChange={(e) => setTagSearch(e.target.value)}
                />
              )}
              <div className="user-group-tag-options">
                {visibleTags.length === 0 ? (
                  <div className="user-group-tag-empty">No tags match.</div>
                ) : (
                  visibleTags.map((tag) => {
                    const id = String(tag.id);
                    const checked = selectedTagIds.has(id);
                    return (
                      <label key={id} className={`user-group-tag-option${checked ? ' is-on' : ''}`}>
                        <GroupCheck checked={checked} onChange={() => onToggleTag?.(id)} label={tag.name} />
                        <TagChip tag={tag} />
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="user-group-filter-section">
            <div className="user-group-filter-heading">
              <span>Role</span>
              {selectedRoleIds.size > 0 && (
                <button type="button" className="user-group-tag-clear" onClick={onClearRoles}>
                  Clear
                </button>
              )}
            </div>
            <div className="user-group-tag-options">
              {roles.map((role) => {
                const checked = selectedRoleIds.has(role.id);
                return (
                  <label key={role.id} className={`user-group-tag-option${checked ? ' is-on' : ''}`}>
                    <GroupCheck checked={checked} onChange={() => onToggleRole?.(role.id)} label={role.name} />
                    <span className={`role-badge-pill user-group-member-role ${role.id}`}>{role.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          {activeCount > 0 && (
            <div className="user-group-tag-foot">
              <button
                type="button"
                className="user-group-tag-clear"
                onClick={() => {
                  onClearTags?.();
                  onClearRoles?.();
                  setTagSearch('');
                }}
              >
                Clear all ({activeCount})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const MemberSortPopover = ({ sort, onSort }) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const currentLabel = SORT_OPTIONS.find(([v]) => v === sort)?.[1] || 'Sort';

  return (
    <div className="user-group-icon-pop" ref={wrapRef}>
      <button
        type="button"
        className={`user-group-icon-btn${sort !== 'name_asc' ? ' is-active' : ''}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={`Sort members: ${currentLabel}`}
        title={`Sort: ${currentLabel}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <ArrowUpDown size={15} aria-hidden="true" />
      </button>
      {open && (
        <div className="user-group-tag-menu user-group-sort-menu" role="listbox" aria-label="Sort members">
          {SORT_OPTIONS.map(([value, label]) => {
            const active = sort === value;
            return (
              <button
                key={value}
                type="button"
                role="option"
                aria-selected={active}
                className={`user-group-sort-option${active ? ' is-on' : ''}`}
                onClick={() => {
                  onSort?.(value);
                  setOpen(false);
                }}
              >
                <span>{label}</span>
                {active && <Check size={14} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};


/** Loads people in pages as the list scrolls, instead of painting every user at once. */
export const UserGroupMemberList = ({
  users,
  members,
  tags = [],
  tagById = new Map(),
  selectedTagIds = new Set(),
  onToggleTag,
  onClearTags,
  selectedRoleIds = new Set(),
  onToggleRole,
  onClearRoles,
  query = '',
  sort = 'name_asc',
  onSort,
  allShownSelected = false,
  someShownSelected = false,
  onToggleShown,
  onToggle,
  mode = 'pick',
  emptyLabel = 'No users match.',
}) => {
  const scrollerRef = useRef(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const selectedMode = mode === 'selected';
  const shownUsers = users.slice(0, visibleCount);
  const hasMore = visibleCount < users.length;

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
  }, [query, mode, sort, users]);

  useEffect(() => {
    const root = scrollerRef.current;
    if (!root || !hasMore) return undefined;
    const loadMore = () => {
      if (root.scrollTop + root.clientHeight >= root.scrollHeight - 140) {
        setVisibleCount((count) => Math.min(users.length, count + PAGE_SIZE));
      }
    };
    loadMore();
    root.addEventListener('scroll', loadMore, { passive: true });
    return () => root.removeEventListener('scroll', loadMore);
  }, [hasMore, users.length, visibleCount]);

  return (
    <div className={`user-group-members user-group-panel-members${selectedMode ? ' is-selected-list' : ''}`}>
      {!selectedMode && (
        <div className="user-group-member user-group-member--select-all">
          <label className="user-group-select-all">
            <GroupCheck
              checked={allShownSelected}
              indeterminate={someShownSelected}
              onChange={onToggleShown}
              label={query.trim() || selectedTagIds.size > 0 || selectedRoleIds.size > 0 ? 'Select all matching' : 'Select all'}
            />
            <span>{query.trim() || selectedTagIds.size > 0 || selectedRoleIds.size > 0 ? 'Select all matching' : 'Select all'}</span>
          </label>
          <div className="user-group-list-tools">
            <MemberFilterPopover
              tags={tags}
              selectedTagIds={selectedTagIds}
              onToggleTag={onToggleTag}
              onClearTags={onClearTags}
              selectedRoleIds={selectedRoleIds}
              onToggleRole={onToggleRole}
              onClearRoles={onClearRoles}
            />
            <MemberSortPopover sort={sort} onSort={onSort} />
          </div>
          <em>
            {members.size > 0 && (
              <span className="user-group-member-picked">{members.size.toLocaleString()} selected</span>
            )}
            {users.length.toLocaleString()} {users.length === 1 ? 'person' : 'people'}
          </em>
        </div>
      )}
      <div ref={scrollerRef} className="user-group-member-scroll">
        {users.length === 0 ? (
          <div className="user-group-member-empty">{emptyLabel}</div>
        ) : (
          <>
            {shownUsers.map((u) => {
              const id = String(u.id);
              const checked = members.has(id);
              if (selectedMode) {
                return (
                  <div key={id} className="user-group-member is-on">
                    <MemberIdentity user={u} tagById={tagById} />
                    <button
                      type="button"
                      className="user-group-member-remove"
                      aria-label={`Remove ${userName(u)}`}
                      onClick={() => onToggle(id)}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                );
              }
              return (
                <label key={id} className={`user-group-member${checked ? ' is-on' : ''}`}>
                  <GroupCheck
                    checked={checked}
                    onChange={() => onToggle(id)}
                    label={userName(u)}
                  />
                  <MemberIdentity user={u} tagById={tagById} />
                </label>
              );
            })}
            {hasMore && (
              <div className="user-group-member-more" aria-live="polite">
                Showing {shownUsers.length.toLocaleString()} of {users.length.toLocaleString()}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
