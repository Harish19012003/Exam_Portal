/**
 * RightsChecklist.jsx
 * Split category / right matrix used in both the Create and Edit user modals.
 */
import React, { useState, useMemo } from 'react';
import { Shield } from 'lucide-react';
import { RIGHTS_MATRIX } from '@exam-view/shared';
import { RIGHTS_CATEGORY_ICONS } from './usersPageHelpers';

/** Only show settings / admin / user-management categories here; data pages are managed via Groups. */
const VISIBLE_CATEGORIES = new Set(['Users', 'Administration', 'System', 'Security']);
const VISIBLE_MATRIX = RIGHTS_MATRIX.filter((row) => VISIBLE_CATEGORIES.has(row.category));
export const VISIBLE_RIGHT_IDS = VISIBLE_MATRIX.flatMap((r) => [r.view, r.edit].filter(Boolean));

/** Rights picker: category list (with n/m badges) on the left, a View / Edit matrix on the right. */
export const RightsChecklist = ({ selected, onChange }) => {
  const groups = useMemo(
    () =>
      VISIBLE_MATRIX.reduce((acc, row) => {
        (acc[row.category] ||= []).push(row);
        return acc;
      }, {}),
    [],
  );
  const idsOf = (rows) => rows.flatMap((r) => [r.view, r.edit].filter(Boolean));
  const categories = Object.keys(groups);
  const [active, setActive] = useState(categories[0]);
  const rows = groups[active] || [];
  const ActiveIcon = RIGHTS_CATEGORY_ICONS[active] || Shield;

  // Edit implies View; removing View also removes Edit.
  const toggle = (row, kind) => {
    const set = new Set(selected);
    if (kind === 'view') {
      if (set.has(row.view)) {
        set.delete(row.view);
        if (row.edit) set.delete(row.edit);
      } else set.add(row.view);
    } else if (set.has(row.edit)) set.delete(row.edit);
    else {
      set.add(row.edit);
      if (row.view) set.add(row.view);
    }
    onChange([...set]);
  };
  const selectAll = () => onChange([...new Set([...selected, ...idsOf(rows)])]);
  const clear = () => {
    const ids = new Set(idsOf(rows));
    onChange(selected.filter((x) => !ids.has(x)));
  };

  const cell = (row, kind) => {
    const id = row[kind];
    if (!id) return <span className="rights-cell-none" aria-hidden="true">—</span>;
    return (
      <input
        type="checkbox"
        aria-label={`${kind === 'view' ? 'View' : 'Edit'} ${row.label}`}
        checked={selected.includes(id)}
        onChange={() => toggle(row, kind)}
      />
    );
  };

  return (
    <div className="rights-split">
      <nav className="rights-cats" aria-label="Rights categories">
        {categories.map((cat) => {
          const Icon = RIGHTS_CATEGORY_ICONS[cat] || Shield;
          const ids = idsOf(groups[cat]);
          const count = ids.filter((id) => selected.includes(id)).length;
          return (
            <button
              key={cat}
              type="button"
              className={`rights-cat${cat === active ? ' is-active' : ''}`}
              onClick={() => setActive(cat)}
            >
              <Icon size={16} />
              <span className="rights-cat-name">{cat}</span>
              <span className={`rights-cat-badge${count === ids.length ? ' is-full' : ''}`}>
                {count}/{ids.length}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="rights-detail">
        <div className="rights-detail-head">
          <span className="rights-detail-title">
            <ActiveIcon size={16} /> {active} Rights
          </span>
          <span className="rights-detail-actions">
            <button type="button" onClick={selectAll}>Select all</button>
            <button type="button" onClick={clear}>Clear</button>
          </span>
        </div>
        <div className="rights-detail-cols">
          <span>Feature / Capability</span>
          <span>View</span>
          <span>Edit</span>
        </div>
        {rows.map((row) => (
          <div key={row.label} className="rights-row">
            <span>{row.label}</span>
            {cell(row, 'view')}
            {cell(row, 'edit')}
          </div>
        ))}
      </div>
    </div>
  );
};
