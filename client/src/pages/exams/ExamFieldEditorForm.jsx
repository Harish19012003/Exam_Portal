/**
 * ExamFieldEditorForm
 *
 * Field creation / editing form extracted from ExamFieldBuilder.
 * All state lives in ExamFieldBuilder; this component is a pure render layer.
 */
import React from 'react';
import { Link2 } from 'lucide-react';
import {
  EXAM_FIELD_TYPES,
  AUTO_FILL_OPTIONS,
  OPTIONS_FIELD_TYPES,
  CHOICE_FIELD_TYPES,
  DATE_LINK_TYPES,
  PHONE_VALIDATION_PRESETS,
  UNIQUE_FIELD_TYPES,
  emptyPhoneValidation,
  emptyAadhaarValidation,
  emptySequenceConfig,
  normalizeSequenceConfig,
  slugifyKey,
  getConfigListOptions,
  loadConfigDropdownLists,
  getDateLinkCandidates,
} from './examFieldTypes';
import { SearchableSelect } from './SearchableSelect';
import { TagMultiPicker } from './TagMultiPicker';
import { SCHEDULE_ROLE_OPTIONS } from './examDateWindow';
import { isTableSourceField } from './tableLookupApi';

/**
 * @param {{
 *   form: object,
 *   setForm: function,
 *   error: string,
 *   setError: function,
 *   formId: string,
 *   isEditing: boolean,
 *   isPage: boolean,
 *   onSave: function,       // form submit handler (e) => void
 *   onCancel: function,     // close / back
 *   onOpenGroups: function, // close editor then open ColumnGroupsModal
 *   allowUnique: boolean,
 *   fields: array,
 *   lookupSources: array,
 *   examSourceFields: array,
 * }} props
 */
export const ExamFieldEditorForm = ({
  form,
  setForm,
  error,
  setError,
  formId,
  isEditing,
  isPage,
  onSave,
  onCancel,
  onOpenGroups,
  allowUnique,
  fields,
  lookupSources,
  examSourceFields,
}) => {
  // ── derived flags ─────────────────────────────────────────────────────────
  const isSmartPick = form.dataType === 'smartPick';
  const needsOptions = OPTIONS_FIELD_TYPES.has(form.dataType);
  const isChoiceField = CHOICE_FIELD_TYPES.has(form.dataType);
  const needsFormula = form.dataType === 'formula';
  const isDateLinkable = DATE_LINK_TYPES.has(form.dataType);

  // ── data for selectors ────────────────────────────────────────────────────
  const configLists = loadConfigDropdownLists();
  const configListOptions = configLists.map((l) => ({
    value: l.id,
    label: `${l.name} (${(l.options || []).length})`,
  }));
  const lookupColumns = lookupSources.find((t) => t.table === form.lookupTable)?.columns || [];
  const linkSourceFields = fields.filter((f) => isTableSourceField(f) && f.id !== form.id);
  const linkSource = linkSourceFields.find((f) => f.key === form.linkedFieldKey);
  const linkColumns =
    lookupSources.find((t) => t.table === linkSource?.tableSource?.table)?.columns || [];
  const examFieldOptions = (examSourceFields || [])
    .filter((f) => f?.key)
    .map((f) => ({ value: f.key, label: f.label || f.key }));
  const previewConfigOptions =
    form.optionsSource === 'config' && form.configListId
      ? getConfigListOptions(form.configListId)
      : [];
  const manualDefaultOptions = String(form.optionsText || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  const defaultValueChoices =
    (form.optionsSource || 'manual') === 'manual'
      ? manualDefaultOptions
      : form.optionsSource === 'config'
        ? previewConfigOptions
        : [];
  const dateLinkOptions = [
    { value: '', label: 'None' },
    ...getDateLinkCandidates(fields, form.id).map((f) => ({
      value: f.key,
      label: f.label,
    })),
  ];

  const footerClass = `exams-drawer-footer exams-drawer-footer-compact${isPage ? ' exams-drawer-footer--sticky' : ''}`;

  // ── render ────────────────────────────────────────────────────────────────
  return (
    <form className="exams-drawer-form" onSubmit={onSave}>
      <div className="exams-drawer-body">
        {error && <div className="exams-form-error">{error}</div>}

        <div className="efb-field-pair">
          <div className="exams-form-group">
            <label htmlFor={`${formId}-label`}>Label</label>
            <input
              id={`${formId}-label`}
              type="text"
              value={form.label}
              onChange={(e) => {
                const nextLabel = e.target.value;
                setForm((p) => {
                  const next = { ...p, label: nextLabel };
                  // Auto-fill key from label until the user edits the key (create only)
                  if (!isEditing && !p.keyTouched) {
                    next.key = slugifyKey(nextLabel);
                  }
                  return next;
                });
                if (error) setError('');
              }}
              placeholder="e.g. Exam Type"
              required
              autoFocus
            />
          </div>

          <div className="exams-form-group">
            <label htmlFor={`${formId}-key`}>
              Key{!isEditing ? ' *' : ''}
            </label>
            <input
              id={`${formId}-key`}
              type="text"
              value={form.key}
              onChange={(e) => {
                if (isEditing) return;
                // Allow typing underscores; full normalize runs on save
                const raw = e.target.value
                  .toLowerCase()
                  .replace(/[^a-z0-9_]/g, '_')
                  .slice(0, 40);
                setForm((p) => ({
                  ...p,
                  key: raw,
                  keyTouched: true,
                }));
                if (error) setError('');
              }}
              placeholder="e.g. exam_type"
              required={!isEditing}
              readOnly={isEditing}
              disabled={isEditing}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={!isEditing ? `${formId}-key-hint` : undefined}
              title={isEditing ? 'Key is locked after create' : undefined}
            />
            {!isEditing ? (
              <p id={`${formId}-key-hint`} className="exams-field-key-hint">
                Letters, numbers, underscore. Auto-filled from label.
              </p>
            ) : null}
          </div>
        </div>

        <div className="efb-field-pair efb-field-pair--type">
          <SearchableSelect
            portal
            id={`${formId}-type`}
            label="Field type"
            value={form.dataType}
            options={EXAM_FIELD_TYPES}
            searchPlaceholder="Search field types…"
            onChange={(next) => {
              setForm((p) => ({
                ...p,
                dataType: next,
                allowMultiple:
                  next === 'multiselect' || next === 'tags'
                    ? true
                    : next === 'dropdown' || next === 'status' || next === 'smartPick'
                      ? false
                      : p.allowMultiple,
                ...(next === 'smartPick'
                  ? { optionsSource: 'table', allowMultiple: false }
                  : p.dataType === 'smartPick' && next !== 'smartPick'
                    ? { optionsSource: 'manual' }
                    : {}),
                ...(next === 'sequence'
                  ? {
                      sequence: normalizeSequenceConfig(p.sequence || emptySequenceConfig()),
                      unique: true,
                      required: false,
                      autoFill: 'none',
                    }
                  : {}),
                sameAsFieldKey: DATE_LINK_TYPES.has(next) ? p.sameAsFieldKey : '',
                phoneValidation:
                  next === 'phone'
                    ? p.phoneValidation || emptyPhoneValidation()
                    : emptyPhoneValidation(),
                aadhaarValidation:
                  next === 'aadhaar'
                    ? {
                        ...emptyAadhaarValidation(),
                        ...(p.aadhaarValidation || {}),
                        enabled: true,
                      }
                    : emptyAadhaarValidation(),
              }));
              if (error) setError('');
            }}
          />

          <div className="efb-field-checks" role="group" aria-label="Field settings">
            {(!form.autoFill || form.autoFill === 'none') &&
              form.dataType !== 'linked' &&
              form.dataType !== 'fromExam' &&
              form.dataType !== 'sequence' && (
                <label className="exams-check-row efb-field-check">
                  <input
                    type="checkbox"
                    checked={form.required}
                    onChange={(e) => setForm((p) => ({ ...p, required: e.target.checked }))}
                  />
                  <span>Required on create</span>
                </label>
              )}

            {allowUnique && form.dataType === 'sequence' && (
              <label className="exams-check-row efb-field-check">
                <input type="checkbox" checked disabled readOnly />
                <span>Unique (always on)</span>
              </label>
            )}

            {allowUnique && form.dataType !== 'sequence' && UNIQUE_FIELD_TYPES.has(form.dataType) && (
              <label className="exams-check-row efb-field-check">
                <input
                  type="checkbox"
                  checked={Boolean(form.unique)}
                  onChange={(e) => setForm((p) => ({ ...p, unique: e.target.checked }))}
                />
                <span>Unique values</span>
              </label>
            )}

            <label className="exams-check-row efb-field-check">
              <input
                type="checkbox"
                checked={Boolean(form.filterAsList)}
                onChange={(e) => setForm((p) => ({ ...p, filterAsList: e.target.checked }))}
              />
              <span>Filter as list from table</span>
            </label>
          </div>
        </div>

        {form.dataType === 'aadhaar' && (
          <div className="exams-options-block">
            <SearchableSelect
              portal
              id={`${formId}-aadhaar-status`}
              label="Write Valid / Not Valid to"
              value={form.aadhaarValidation?.statusFieldKey || ''}
              options={(fields || [])
                .filter((f) => f?.key && f.id !== form.id && f.key !== form.key)
                .map((f) => ({
                  value: f.key,
                  label: `${f.label || f.key} (${f.key})`,
                }))}
              placeholder="Pick status column…"
              searchPlaceholder="Search columns…"
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  aadhaarValidation: {
                    ...emptyAadhaarValidation(),
                    ...(p.aadhaarValidation || {}),
                    enabled: true,
                    statusFieldKey: next,
                  },
                }))
              }
            />
            <div className="exams-form-group">
              <label htmlFor={`${formId}-aadhaar-valid`}>Valid label</label>
              <input
                id={`${formId}-aadhaar-valid`}
                type="text"
                value={form.aadhaarValidation?.validValue || 'Valid'}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    aadhaarValidation: {
                      ...emptyAadhaarValidation(),
                      ...(p.aadhaarValidation || {}),
                      enabled: true,
                      validValue: e.target.value,
                    },
                  }))
                }
              />
            </div>
            <div className="exams-form-group">
              <label htmlFor={`${formId}-aadhaar-invalid`}>Not Valid label</label>
              <input
                id={`${formId}-aadhaar-invalid`}
                type="text"
                value={form.aadhaarValidation?.invalidValue || 'Not Valid'}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    aadhaarValidation: {
                      ...emptyAadhaarValidation(),
                      ...(p.aadhaarValidation || {}),
                      enabled: true,
                      invalidValue: e.target.value,
                    },
                  }))
                }
              />
            </div>
          </div>
        )}

        {form.dataType === 'phone' && (
          <div className="exams-options-block">
            <SearchableSelect
              portal
              id={`${formId}-phone-validation`}
              label="Phone validation"
              value={form.phoneValidation?.mode || 'none'}
              options={PHONE_VALIDATION_PRESETS}
              searchPlaceholder="Search rules…"
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  phoneValidation: {
                    mode: next,
                    pattern: next === 'custom' ? p.phoneValidation?.pattern || '' : '',
                    message: p.phoneValidation?.message || '',
                  },
                }))
              }
            />
            {(form.phoneValidation?.mode || 'none') !== 'none' &&
              form.phoneValidation?.mode !== 'custom' && (
                <p className="exams-config-empty-hint">
                  {
                    PHONE_VALIDATION_PRESETS.find(
                      (p) => p.value === form.phoneValidation?.mode,
                    )?.message
                  }
                </p>
              )}
            {form.phoneValidation?.mode === 'custom' && (
              <>
                <div className="exams-form-group">
                  <label htmlFor={`${formId}-phone-regex`}>Custom regex *</label>
                  <input
                    id={`${formId}-phone-regex`}
                    type="text"
                    value={form.phoneValidation?.pattern || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        phoneValidation: {
                          ...p.phoneValidation,
                          mode: 'custom',
                          pattern: e.target.value,
                        },
                      }))
                    }
                    placeholder="e.g. ^[6-9]\d{9}$"
                    spellCheck={false}
                    required
                  />
                </div>
                <div className="exams-form-group">
                  <label htmlFor={`${formId}-phone-msg`}>Error message</label>
                  <input
                    id={`${formId}-phone-msg`}
                    type="text"
                    value={form.phoneValidation?.message || ''}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        phoneValidation: {
                          ...p.phoneValidation,
                          mode: 'custom',
                          message: e.target.value,
                        },
                      }))
                    }
                    placeholder="Shown when the number does not match"
                  />
                </div>
              </>
            )}
            <SearchableSelect
              portal
              id={`${formId}-phone-lookup-table`}
              label="Match from table (optional)"
              value={form.lookupTable || ''}
              options={[
                { value: '', label: 'No lookup' },
                ...lookupSources.map((t) => ({ value: t.table, label: t.label })),
              ]}
              searchPlaceholder="Search tables…"
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  lookupTable: next,
                  lookupColumn: '',
                  lookupDetail: '',
                }))
              }
            />
            {form.lookupTable ? (
              <>
                <SearchableSelect
                  portal
                  id={`${formId}-phone-lookup-column`}
                  label="Match column (phone number)"
                  value={form.lookupColumn || ''}
                  options={lookupColumns.map((c) => ({ value: c.key, label: c.label }))}
                  searchPlaceholder="Search columns…"
                  onChange={(next) => setForm((p) => ({ ...p, lookupColumn: next }))}
                />
                {form.lookupColumn && isPage ? (
                  <button
                    type="button"
                    className="exams-text-add-btn"
                    onClick={onOpenGroups}
                  >
                    <Link2 size={13} />
                    Open Groups
                  </button>
                ) : null}
              </>
            ) : null}
          </div>
        )}

        {form.dataType === 'sequence' ? (
          <div className="exams-sequence-block">
            <div className="exams-sequence-preview" aria-live="polite">
              <span className="exams-sequence-preview-label">Next code</span>
              <code className="exams-sequence-preview-code">
                {String(form.sequence?.prefix || '')}
                {String(Number(form.sequence?.next) || 0).padStart(
                  Math.max(1, Number(form.sequence?.padLength) || 4),
                  '0',
                )}
              </code>
              <span className="exams-sequence-preview-hint">Assigned on create · locked afterward</span>
            </div>

            <div className="exams-form-group">
              <label htmlFor={`${formId}-seq-prefix`}>Prefix</label>
              <input
                id={`${formId}-seq-prefix`}
                type="text"
                value={form.sequence?.prefix ?? ''}
                maxLength={32}
                placeholder="CC"
                autoComplete="off"
                spellCheck={false}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    sequence: { ...(p.sequence || emptySequenceConfig()), prefix: e.target.value },
                  }))
                }
              />
            </div>

            <div className="exams-form-row exams-sequence-grid">
              <div className="exams-form-group">
                <label htmlFor={`${formId}-seq-start`}>Start at</label>
                <input
                  id={`${formId}-seq-start`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={form.sequence?.startAt ?? 1001}
                  onChange={(e) => {
                    const startAt = Math.max(0, Math.floor(Number(e.target.value) || 0));
                    setForm((p) => ({
                      ...p,
                      sequence: {
                        ...(p.sequence || emptySequenceConfig()),
                        startAt,
                      },
                    }));
                  }}
                />
              </div>
              <div className="exams-form-group">
                <label htmlFor={`${formId}-seq-pad`}>Digits</label>
                <input
                  id={`${formId}-seq-pad`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={12}
                  value={form.sequence?.padLength ?? 4}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      sequence: {
                        ...(p.sequence || emptySequenceConfig()),
                        padLength: Math.min(12, Math.max(1, Math.floor(Number(e.target.value) || 4))),
                      },
                    }))
                  }
                />
              </div>
              <div className="exams-form-group">
                <label htmlFor={`${formId}-seq-next`}>Next number</label>
                <input
                  id={`${formId}-seq-next`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={form.sequence?.next ?? 1001}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      sequence: {
                        ...(p.sequence || emptySequenceConfig()),
                        next: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      },
                    }))
                  }
                />
              </div>
            </div>

            <div className="exams-sequence-actions">
              <button
                type="button"
                className="exams-btn secondary compact"
                onClick={() =>
                  setForm((p) => {
                    const seq = p.sequence || emptySequenceConfig();
                    return { ...p, sequence: { ...seq, next: seq.startAt } };
                  })
                }
              >
                Reset next to start
              </button>
            </div>
          </div>
        ) : null}



        {/* Auto-fill is a create-form option — not used by Field presets (page mode). */}
        {!isPage &&
        form.dataType !== 'linked' &&
        form.dataType !== 'fromExam' &&
        form.dataType !== 'sequence' ? (
          <SearchableSelect
            portal
            id={`${formId}-autofill`}
            label="Auto-fill"
            value={form.autoFill || 'none'}
            options={AUTO_FILL_OPTIONS}
            searchPlaceholder="Search…"
            onChange={(next) =>
              setForm((p) => ({
                ...p,
                autoFill: next,
                required: next !== 'none' ? false : p.required,
              }))
            }
          />
        ) : null}

        {isDateLinkable && (
          <div className="exams-options-block">
            <SearchableSelect
              portal
              id={`${formId}-schedule-role`}
              label="Date chips (Exam management)"
              value={form.scheduleRole || ''}
              options={SCHEDULE_ROLE_OPTIONS}
              placeholder="Not used for chips"
              searchThreshold={8}
              onChange={(next) => setForm((p) => ({ ...p, scheduleRole: next }))}
            />
            <p className="exams-config-empty-hint">
              Map this field as Schedule start or Schedule end for Upcoming / Today / Last 7 days. One of each.
            </p>
            <SearchableSelect
              portal
              id={`${formId}-same-as`}
              label="Same as date field"
              value={form.sameAsFieldKey || ''}
              options={dateLinkOptions}
              placeholder="None"
              searchPlaceholder="Search date fields…"
              onChange={(next) =>
                setForm((p) => ({
                  ...p,
                  sameAsFieldKey: next,
                  sameAsDefaultOn: next ? p.sameAsDefaultOn !== false : true,
                }))
              }
            />
            {form.sameAsFieldKey ? (
              <label className="exams-check-row">
                <input
                  type="checkbox"
                  checked={form.sameAsDefaultOn !== false}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, sameAsDefaultOn: e.target.checked }))
                  }
                />
                <span>Default "same as" ON in create form</span>
              </label>
            ) : (
              <p className="exams-config-empty-hint">
                {dateLinkOptions.length > 1
                  ? 'Pick another date field to mirror on the create form.'
                  : 'Add another date field first, then you can link this one to it.'}
              </p>
            )}
          </div>
        )}

        {needsOptions && (
          <div className="exams-options-block">
            {(isChoiceField || form.dataType === 'tags') && !isSmartPick && (
              <div className="exams-form-group">
                <span className="exams-audit-label">Options source</span>
                <div className="exams-source-toggle" role="group" aria-label="Options source">
                  <button
                    type="button"
                    className={`exams-source-btn ${(form.optionsSource || 'manual') === 'manual' ? 'active' : ''}`}
                    onClick={() => {
                      setForm((p) => ({ ...p, optionsSource: 'manual' }));
                      if (error) setError('');
                    }}
                  >
                    Manual
                  </button>
                  <button
                    type="button"
                    className={`exams-source-btn ${form.optionsSource === 'config' ? 'active' : ''}`}
                    onClick={() => {
                      setForm((p) => ({ ...p, optionsSource: 'config' }));
                      if (error) setError('');
                    }}
                  >
                    Config list
                  </button>
                  {isChoiceField && (
                    <button
                      type="button"
                      className={`exams-source-btn ${form.optionsSource === 'userTags' ? 'active' : ''}`}
                      onClick={() => {
                        setForm((p) => ({
                          ...p,
                          optionsSource: 'userTags',
                          // Keep current multi flag — Dropdown stays single; Multiselect dropdown stays multi.
                        }));
                        if (error) setError('');
                      }}
                    >
                      User tags
                    </button>
                  )}
                </div>
              </div>
            )}

            {isChoiceField && form.dataType !== 'multiselect' && form.dataType !== 'dropdown' && (
              <label className="exams-check-row">
                <input
                  type="checkbox"
                  checked={Boolean(form.allowMultiple)}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, allowMultiple: e.target.checked }))
                  }
                />
                <span>Allow multiple selection</span>
              </label>
            )}

            {form.optionsSource === 'userTags' && !isSmartPick ? (
              <TagMultiPicker
                label="User tags"
                hint=""
                value={form.userTagIds || []}
                onChange={(next) => {
                  setForm((p) => ({ ...p, userTagIds: next }));
                  if (error) setError('');
                }}
              />
            ) : isSmartPick || form.optionsSource === 'table' ? (
              <>
                <SearchableSelect
                  portal
                  id={`${formId}-lookup-table`}
                  label="Read from table"
                  value={form.lookupTable}
                  options={lookupSources.map((t) => ({ value: t.table, label: t.label }))}
                  placeholder={lookupSources.length ? 'Select a table…' : 'Loading tables…'}
                  searchThreshold={8}
                  onChange={(next) => {
                    setForm((p) => ({ ...p, lookupTable: next, lookupColumn: '', lookupDetail: '' }));
                    if (error) setError('');
                  }}
                />
                {form.lookupTable && (
                  <>
                    <SearchableSelect
                      portal
                      id={`${formId}-lookup-column`}
                      label="Show this column"
                      value={form.lookupColumn}
                      options={lookupColumns.map((c) => ({ value: c.key, label: c.label }))}
                      placeholder="Select a column…"
                      searchPlaceholder="Search columns…"
                      onChange={(next) => {
                        setForm((p) => ({ ...p, lookupColumn: next }));
                        if (error) setError('');
                      }}
                    />
                    <SearchableSelect
                      portal
                      id={`${formId}-lookup-detail`}
                      label="Also show (optional)"
                      value={form.lookupDetail}
                      options={[
                        { value: '', label: 'None' },
                        ...lookupColumns
                          .filter((c) => c.key !== form.lookupColumn)
                          .map((c) => ({ value: c.key, label: c.label })),
                      ]}
                      placeholder="None"
                      searchPlaceholder="Search columns…"
                      onChange={(next) => setForm((p) => ({ ...p, lookupDetail: next }))}
                    />
                  </>
                )}
                {form.lookupTable && form.lookupColumn && isPage ? (
                  <button
                    type="button"
                    className="exams-text-add-btn"
                    onClick={onOpenGroups}
                  >
                    <Link2 size={13} />
                    Open Groups
                  </button>
                ) : null}
              </>
            ) : (form.optionsSource || 'manual') === 'manual' ? (
              <div className="exams-form-group">
                <label htmlFor={`${formId}-options`}>Options (one per line)</label>
                <textarea
                  id={`${formId}-options`}
                  value={form.optionsText}
                  onChange={(e) => {
                    setForm((p) => ({ ...p, optionsText: e.target.value }));
                    if (error) setError('');
                  }}
                  placeholder={'Active\nInactive\nPending'}
                  rows={5}
                />
              </div>
            ) : configListOptions.length === 0 ? (
              <p className="exams-config-empty-hint">
                No Config lists yet. Create one in Settings → Config, then come back.
              </p>
            ) : (
              <>
                <SearchableSelect
                  portal
                  id={`${formId}-config-list`}
                  label="Config dropdown list"
                  value={form.configListId || ''}
                  options={configListOptions}
                  placeholder="Select a list…"
                  searchPlaceholder="Search lists…"
                  onChange={(next) => {
                    setForm((p) => ({ ...p, configListId: next }));
                    if (error) setError('');
                  }}
                />
              </>
            )}

            {(form.optionsSource || 'manual') !== 'table' &&
              form.optionsSource !== 'userTags' &&
              !(form.autoFill && form.autoFill !== 'none') && (
                <SearchableSelect
                  portal
                  id={`${formId}-default-value`}
                  label="Default value"
                  value={
                    defaultValueChoices.includes(String(form.defaultValue || '').trim())
                      ? String(form.defaultValue || '').trim()
                      : ''
                  }
                  options={[
                    { value: '', label: 'None' },
                    ...defaultValueChoices.map((opt) => ({ value: opt, label: opt })),
                  ]}
                  placeholder="None"
                  searchThreshold={8}
                  onChange={(next) => setForm((p) => ({ ...p, defaultValue: next }))}
                />
              )}
          </div>
        )}

        {form.dataType === 'linked' && (
          <div className="exams-options-block">
            {linkSourceFields.length === 0 ? (
              <p className="exams-config-empty-hint">
                Add a field that reads from a table (options source "Table column") first, then link to it here.
              </p>
            ) : (
              <>
                <SearchableSelect
                  portal
                  id={`${formId}-linked-field`}
                  label="Read from field"
                  value={form.linkedFieldKey}
                  options={linkSourceFields.map((f) => ({ value: f.key, label: f.label }))}
                  placeholder="Select a field…"
                  searchThreshold={8}
                  onChange={(next) => {
                    setForm((p) => ({ ...p, linkedFieldKey: next, linkedColumn: '' }));
                    if (error) setError('');
                  }}
                />
                {linkSource && (
                  <SearchableSelect
                    portal
                    id={`${formId}-linked-column`}
                    label="Show this column"
                    value={form.linkedColumn}
                    options={linkColumns.map((c) => ({ value: c.key, label: c.label }))}
                    placeholder={linkColumns.length ? 'Select a column…' : 'Loading columns…'}
                    searchPlaceholder="Search columns…"
                    onChange={(next) => {
                      setForm((p) => ({ ...p, linkedColumn: next }));
                      if (error) setError('');
                    }}
                  />
                )}
                <p className="exams-config-empty-hint">
                  Read-only. Shows that column of the row picked in the field above, and follows it live.
                </p>
              </>
            )}
          </div>
        )}

        {form.dataType === 'fromExam' && (
          <div className="exams-options-block">
            {examFieldOptions.length === 0 ? (
              <p className="exams-config-empty-hint">
                "From exam" mirrors a value from Exam management onto every center row. Open this builder from a
                center list after exam fields exist.
              </p>
            ) : (
              <>
                <SearchableSelect
                  portal
                  id={`${formId}-exam-field`}
                  label="Exam field to show"
                  value={form.examFieldKey}
                  options={examFieldOptions}
                  placeholder="Select an exam field…"
                  searchThreshold={8}
                  onChange={(next) => {
                    setForm((p) => ({ ...p, examFieldKey: next }));
                    if (error) setError('');
                  }}
                />
                <p className="exams-config-empty-hint">
                  Read-only. Every center row shows that exam's current value (not stored on the center).
                </p>
              </>
            )}
          </div>
        )}

        {needsFormula && (
          <div className="exams-form-group">
            <label htmlFor={`${formId}-formula`}>Formula</label>
            <input
              id={`${formId}-formula`}
              type="text"
              value={form.formula}
              onChange={(e) => {
                setForm((p) => ({ ...p, formula: e.target.value }));
                if (error) setError('');
              }}
              placeholder="e.g. {shifts} * {centres}"
            />
          </div>
        )}
      </div>

      <div className={isPage ? 'exams-drawer-footer efb-field-modal-foot' : footerClass}>
        <button type="button" className="exams-btn secondary efb-field-modal-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="exams-btn primary efb-field-modal-btn">
          {isEditing ? 'Save changes' : 'Create field'}
        </button>
      </div>
    </form>
  );
};
