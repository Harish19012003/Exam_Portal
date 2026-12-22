import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Globe, Search } from 'lucide-react';
import { SIGNED_IN_BLOCKED_PAGES } from '@exam-view/shared';
import { Modal } from '../../components/communications/Modal';
import { Button } from '../../components/Button';
import { apiClient } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { refreshAccess } from '../../hooks/useAccess';
import { useSignedInAccess } from '../../hooks/useUsersQuery';
import { PERMISSION_PAGES } from './permissionPages';
import './SignedInPagesModal.css';

const ITEMS = PERMISSION_PAGES.filter((item) => !SIGNED_IN_BLOCKED_PAGES.includes(item.id));

/** Nearest top-level item above each child (Exams for exam tabs, Device Master for device tabs). */
const PARENT_OF = (() => {
  const map = new Map();
  let parent = null;
  ITEMS.forEach((item) => {
    if (!item.depth) parent = item.id;
    else if (parent) map.set(item.id, parent);
  });
  return map;
})();

const childrenOf = (id) => ITEMS.filter((item) => PARENT_OF.get(item.id) === id).map((item) => item.id);
const labelOf = (id) => ITEMS.find((item) => item.id === id)?.label || id;

/** Lets a Super Admin pick pages every signed-in user can view (view-only, never Settings / Users). */
export const SignedInPagesModal = ({ open, onClose, canEdit = true }) => {
  const queryClient = useQueryClient();
  const query = useSignedInAccess({ enabled: open });
  const savedIds = useMemo(() => new Set(query.data?.ids || []), [query.data]);
  const [draft, setDraft] = useState(null);
  const [search, setSearch] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selected = draft || savedIds;
  const added = [...selected].filter((id) => !savedIds.has(id));
  const removed = [...savedIds].filter((id) => !selected.has(id));
  const dirty = added.length > 0 || removed.length > 0;

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ITEMS;
    return ITEMS.filter((item) => `${item.label} ${item.description || ''}`.toLowerCase().includes(q));
  }, [search]);

  const close = () => {
    setDraft(null);
    setConfirming(false);
    setError('');
    setSearch('');
    onClose();
  };

  const toggle = (id) => {
    setConfirming(false);
    setDraft(() => {
      const next = new Set(selected);
      if (next.has(id)) {
        next.delete(id);
        childrenOf(id).forEach((child) => next.delete(child));
      } else {
        next.add(id);
        const parent = PARENT_OF.get(id);
        if (parent) next.add(parent);
      }
      return next;
    });
  };

  const save = async () => {
    if (!dirty || saving) return;
    if (added.length && !confirming) {
      setConfirming(true);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const res = await apiClient.put('/users/signed-in-access', { ids: [...selected] });
      queryClient.setQueryData(queryKeys.users.signedInAccess(), res.data?.data || { ids: [...selected] });
      refreshAccess();
      close();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <>
      {confirming ? (
        <span className="signed-in-confirm" role="alert">
          <AlertTriangle size={14} aria-hidden="true" />
          Every signed-in user will be able to view {added.map(labelOf).join(', ')}.
        </span>
      ) : (
        <span className="signed-in-foot-hint">
          {selected.size} {selected.size === 1 ? 'page' : 'pages'} open to all signed-in users
        </span>
      )}
      <div className="signed-in-foot-actions">
        <Button onClick={confirming ? () => setConfirming(false) : close} disabled={saving}>
          {confirming ? 'Back' : 'Cancel'}
        </Button>
        {canEdit && (
          <Button variant="primary" onClick={save} disabled={!dirty || saving}>
            {saving ? 'Saving…' : confirming ? 'Yes, allow' : 'Save'}
          </Button>
        )}
      </div>
    </>
  );

  return (
    <Modal open={open} onClose={close} title="Pages for all signed-in users" size="lg" footer={footer} footerJustify="justify-between" fixedHeight>
      <div className="signed-in-pages">
        <p className="signed-in-banner">
          <Globe size={16} aria-hidden="true" />
          <span>
            Turned-on pages can be <strong>viewed</strong> by everyone who is signed in, whatever their group. People who
            are not signed in never see them. Editing still needs a group, and a personal <strong>Block</strong> still
            wins.
          </span>
        </p>

        <label className="signed-in-search" htmlFor="signed-in-search">
          <Search size={15} aria-hidden="true" />
          <input
            id="signed-in-search"
            type="search"
            value={search}
            placeholder="Search pages"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>

        {query.isLoading ? (
          <p className="signed-in-empty">Loading…</p>
        ) : query.isError ? (
          <p className="signed-in-error" role="alert">Could not load the current list.</p>
        ) : (
          <ul className="signed-in-list">
            {shown.map((item) => {
              const Icon = item.icon;
              const on = selected.has(item.id);
              const isData = item.kind === 'area';
              return (
                <li key={item.id} className={`signed-in-row${item.depth ? ' is-child' : ''}${on ? ' is-on' : ''}`}>
                  {Icon ? <Icon size={16} aria-hidden="true" className="signed-in-icon" /> : null}
                  <span className="signed-in-copy">
                    <strong>{item.label}</strong>
                    {isData && on ? <small className="signed-in-warn">Shows table data to everyone</small> : null}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${on ? 'Stop allowing' : 'Allow'} ${item.label} for all signed-in users`}
                    className={`signed-in-switch${on ? ' on' : ''}`}
                    disabled={!canEdit || saving}
                    onClick={() => toggle(item.id)}
                  >
                    <span aria-hidden="true" />
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="signed-in-empty">No pages match.</li>}
          </ul>
        )}

        {error ? <p className="signed-in-error" role="alert">{error}</p> : null}
      </div>
    </Modal>
  );
};
