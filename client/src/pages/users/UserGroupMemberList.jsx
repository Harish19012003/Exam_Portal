import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { TagChip } from './UserTagDialogs';
import { ROLE_LABELS } from './usersPageHelpers';
import { avatarColor, getInitials } from '../../components/DynamicTable/utils';
import { SearchableSelect } from '../exams/SearchableSelect';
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

/** Loads people in pages as the list scrolls, instead of painting every user at once. */
export const UserGroupMemberList = ({
  users,
  members,
  tagById = new Map(),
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
              label={query.trim() ? 'Select all matching' : 'Select all'}
            />
            <span>{query.trim() ? 'Select all matching' : 'Select all'}</span>
          </label>
          <div className="user-group-sort">
            <span>Sort</span>
            <SearchableSelect
              ariaLabel="Sort members"
              value={sort}
              options={SORT_OPTIONS.map(([value, label]) => ({ value, label }))}
              onChange={(value) => onSort?.(value)}
              searchThreshold={8}
              portal
              menuMinWidth={168}
            />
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
