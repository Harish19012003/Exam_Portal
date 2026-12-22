import React, { useMemo, useState } from 'react';
import { Eye, Pencil, Plus, Trash2, X } from 'lucide-react';
import { ROW_RULE_OPS, SCOPE_ACTION_IDS, TABLE_ACTIONS } from '@exam-view/shared';
import { SearchableSelect } from '../exams/SearchableSelect';

const ACTION_HELP = {
  view: 'See the table',
  create: 'Add new records',
  edit: 'Change existing records',
  delete: 'Remove records',
  import: 'Upload CSV files',
  export: 'Download CSV / Excel / PDF',
  configure: 'Change fields & table features',
  record_sidebar: 'Open the sub item sidebar',
};

const OP_WORDS = {
  in: 'is one of',
  not_in: 'is not one of',
  contains: 'contains',
  is_me: 'is the person themselves',
  not_empty: 'is filled in',
  is_empty: 'is empty',
};

const LEVEL_WORD = { edit: 'Editable', view: 'View only', hidden: 'Hidden' };

/** Covered by page-level Rights, the See all exams card, or the row choice below. */
const HIDDEN_ACTION_IDS = new Set(['view', 'create', 'edit', ...SCOPE_ACTION_IDS]);
const VISIBLE_TABLE_ACTIONS = TABLE_ACTIONS.filter((a) => !HIDDEN_ACTION_IDS.has(a.id));

export const ActionsBlock = ({ title, actions, mode, disabled, onToggle }) => (
  <div className="perm-block">
    <h4>{title}</h4>
    <div className="perm-actions">
      {VISIBLE_TABLE_ACTIONS.map((a) => {
        const on = Boolean(actions[a.id]);
        return (
          <button
            key={a.id}
            type="button"
            aria-pressed={on}
            title={ACTION_HELP[a.id]}
            disabled={disabled}
            className={`perm-action${on ? ' on' : ''}`}
            onClick={() => onToggle(a.id)}
          >
            <strong>{mode === 'deny' ? `No ${a.label.toLowerCase()}` : a.label}</strong>
          </button>
        );
      })}
    </div>
  </div>
);

export const ColumnsBlock = ({ copy, mode, columns, loading, values, defaultLevel, disabled, onChange }) => {
  const [query, setQuery] = useState('');
  const extra = Object.keys(values).filter((k) => !columns.some((c) => c.key === k));
  const all = [...columns, ...extra.map((k) => ({ key: k, label: k }))];
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((c) => `${c.label} ${c.key}`.toLowerCase().includes(q)) : all;

  return (
    <div className="perm-block">
      <h4>{copy.columnsTitle}</h4>
      <p className="perm-hint">{copy.columnsHint}</p>
      {loading ? (
        <p className="perm-hint">Loading columns…</p>
      ) : all.length === 0 ? (
        <p className="perm-hint">This table has no fields yet.</p>
      ) : (
        <>
          {all.length > 8 && (
            <input
              type="search"
              className="user-group-input perm-search"
              placeholder="Search columns…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          <div className="perm-columns">
            {shown.map((c) => {
              const current = values[c.key] || '';
              return (
                <div key={c.key} className="perm-column">
                  <span className="perm-column-name" title={c.key}>
                    {c.label}
                  </span>
                  <div className="perm-seg" role="radiogroup" aria-label={`${c.label} column`}>
                    {copy.columnChoices.map((choice) => {
                      const Icon = choice.icon;
                      const active = current === choice.id;
                      return (
                        <button
                          key={choice.id || 'auto'}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          disabled={disabled}
                          className={`perm-seg-btn${active ? ' on' : ''} level-${choice.id || 'auto'}`}
                          title={
                            choice.id === '' && mode === 'group'
                              ? `Follows the access level: ${LEVEL_WORD[defaultLevel]}`
                              : undefined
                          }
                          onClick={() => onChange(c.key, choice.id)}
                        >
                          {Icon && <Icon size={12} aria-hidden="true" />}
                          <span>
                            {choice.id === '' && mode === 'group' ? `Auto · ${LEVEL_WORD[defaultLevel]}` : choice.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

const TAG_FILTER_CHOICES = {
  group: [
    { allRows: false, label: 'Filter by their tags', hint: 'Only rows assigned to them or their tags, plus unassigned rows.' },
    { allRows: true, label: 'Show all rows', hint: 'Every row in this tab, whoever it is assigned to.' },
  ],
  grant: [
    { allRows: false, label: 'No change', hint: 'Follows their groups.' },
    { allRows: true, label: 'Show all rows', hint: 'Every row in this tab, whoever it is assigned to.' },
  ],
  deny: [
    { allRows: false, label: 'No change', hint: 'Follows their groups.' },
    { allRows: true, label: 'Always filter by tags', hint: 'Show all rows from a group is ignored for this person.' },
  ],
};

const TagFilterChoice = ({ mode, allRows, disabled, onChange }) => {
  const choices = TAG_FILTER_CHOICES[mode] || TAG_FILTER_CHOICES.group;
  const active = choices.find((c) => c.allRows === allRows) || choices[0];
  return (
    <div className="perm-tag-filter">
      <div className="perm-seg" role="radiogroup" aria-label="Which rows they see">
        {choices.map((choice) => (
          <button
            key={String(choice.allRows)}
            type="button"
            role="radio"
            aria-checked={choice.allRows === allRows}
            disabled={disabled}
            className={`perm-seg-btn${choice.allRows === allRows ? ' on' : ''}`}
            onClick={() => onChange(choice.allRows)}
          >
            <span>{choice.label}</span>
          </button>
        ))}
      </div>
      <p className="perm-hint">{active.hint}</p>
    </div>
  );
};

export const RowsBlock = ({ copy, mode = 'group', tagFilter = null, rules, fields, disabled, onChange }) => {
  const setRule = (i, patch) => onChange(rules.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const remove = (i) => onChange(rules.filter((_, idx) => idx !== i));
  const add = () => onChange([...rules, { field: fields[0]?.key || '', op: 'in', values: [] }]);

  return (
    <div className="perm-block">
      <h4>{copy.rowsTitle}</h4>
      {tagFilter && (
        <TagFilterChoice mode={mode} allRows={tagFilter.allRows} disabled={disabled} onChange={tagFilter.onChange} />
      )}
      {rules.length === 0 ? (
        <p className="perm-hint">{copy.rowsEmpty}</p>
      ) : (
        <div className="perm-rules">
          {rules.map((rule, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span className="perm-rule-and">and</span>}
              <RuleRow
                lead={i === 0 ? copy.rowsLead : null}
                rule={rule}
                fields={fields}
                disabled={disabled}
                onChange={(patch) => setRule(i, patch)}
                onRemove={() => remove(i)}
              />
            </React.Fragment>
          ))}
        </div>
      )}
      <button type="button" className="perm-add-rule" disabled={disabled || fields.length === 0} onClick={add}>
        <Plus size={14} />
        <span>{rules.length ? 'Add another condition' : 'Add a row rule'}</span>
      </button>
    </div>
  );
};

const RuleRow = ({ lead, rule, fields, disabled, onChange, onRemove }) => {
  const op = ROW_RULE_OPS.find((o) => o.id === rule.op) || ROW_RULE_OPS[0];
  const fieldOptions = useMemo(
    () =>
      fields.some((f) => f.key === rule.field) || !rule.field
        ? fields
        : [...fields, { key: rule.field, label: rule.field, options: [] }],
    [fields, rule.field],
  );
  const field = fieldOptions.find((f) => f.key === rule.field);

  return (
    <div className="perm-rule">
      {lead && <span className="perm-rule-lead">{lead}</span>}
      <div className="perm-select-wrap perm-select-wrap--field">
        <SearchableSelect
          ariaLabel="Column"
          value={rule.field}
          disabled={disabled}
          options={fieldOptions.map((f) => ({ value: f.key, label: f.label }))}
          onChange={(value) => onChange({ field: value })}
          searchThreshold={6}
          portal
          menuMinWidth={200}
        />
      </div>
      <div className="perm-select-wrap perm-select-wrap--op">
        <SearchableSelect
          ariaLabel="Condition"
          value={op.id}
          disabled={disabled}
          options={ROW_RULE_OPS.map((o) => ({ value: o.id, label: OP_WORDS[o.id] || o.label }))}
          onChange={(value) => onChange({ op: value })}
          searchThreshold={10}
          portal
          menuMinWidth={160}
        />
      </div>
      {op.needsValues ? (
        <TagInput
          values={rule.values || []}
          suggestions={field?.options || []}
          disabled={disabled}
          onChange={(values) => onChange({ values })}
        />
      ) : (
        op.id === 'is_me' && <span className="perm-rule-note">matches their user ID, email or full name</span>
      )}
      <button
        type="button"
        className="perm-rule-remove"
        onClick={onRemove}
        disabled={disabled}
        aria-label="Remove condition"
        title="Remove condition"
      >
        <Trash2 size={14} />
      </button>
    </div>
  );
};

let tagListSeq = 0;

/** Values as chips: type and press Enter / comma, or pick a suggestion. */
const TagInput = ({ values, suggestions, disabled, onChange }) => {
  const [text, setText] = useState('');
  const [listId] = useState(() => `perm-tags-${++tagListSeq}`);

  const commit = (raw) => {
    const parts = String(raw || '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const next = [...values];
    parts.forEach((p) => {
      if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
    });
    onChange(next);
    setText('');
  };

  return (
    <div className={`perm-tags${disabled ? ' disabled' : ''}`}>
      {values.map((v) => (
        <span key={v} className="perm-tag">
          {v}
          <button
            type="button"
            aria-label={`Remove ${v}`}
            disabled={disabled}
            onClick={() => onChange(values.filter((x) => x !== v))}
          >
            <X size={11} />
          </button>
        </span>
      ))}
      <input
        value={text}
        disabled={disabled}
        list={suggestions.length ? listId : undefined}
        placeholder={values.length ? 'Add more…' : 'Type a value, press Enter'}
        aria-label="Values"
        onChange={(e) => {
          const v = e.target.value;
          if (v.includes(',')) commit(v);
          else setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit(text);
          } else if (e.key === 'Backspace' && !text && values.length) {
            onChange(values.slice(0, -1));
          }
        }}
        onBlur={() => commit(text)}
      />
      {suggestions.length > 0 && (
        <datalist id={listId}>
          {suggestions
            .filter((s) => !values.includes(s))
            .map((s) => (
              <option key={s} value={s} />
            ))}
        </datalist>
      )}
    </div>
  );
};
