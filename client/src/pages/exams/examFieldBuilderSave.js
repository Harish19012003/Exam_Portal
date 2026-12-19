import {
  CHOICE_FIELD_TYPES,
  DATE_LINK_TYPES,
  OPTIONS_FIELD_TYPES,
  UNIQUE_FIELD_TYPES,
  emptySequenceConfig,
  getConfigListOptions,
  isValidFieldKey,
  isValidRegexPattern,
  normalizeFieldKey,
  normalizeSequenceConfig,
  slugifyKey,
} from './examFieldTypes';

const parseOptions = (text) =>
  String(text || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

export function createExamFieldSaveHandler({
  form,
  fields,
  isEditing,
  needsOptions,
  isChoiceField,
  needsFormula,
  allowUnique,
  reservedKeys,
  examFieldOptions,
  setError,
  onChange,
  closeEditor,
}) {
  return (e) => {
    e.preventDefault();
    const label = form.label.trim();
    if (!label) {
      setError('Field label is required.');
      return;
    }

    const optionsSource =
      form.dataType === 'smartPick'
        ? 'table'
        : form.dataType === 'phone' && form.lookupTable && form.lookupColumn
          ? 'table'
          : isChoiceField || form.dataType === 'tags'
            ? form.optionsSource || 'manual'
            : 'manual';

    if (form.dataType === 'phone' && (form.lookupTable || form.lookupColumn) && (!form.lookupTable || !form.lookupColumn)) {
      setError('Choose the table and match column for phone lookup, or clear both.');
      return;
    }

    let options = [];
    if (needsOptions) {
      if (optionsSource === 'config') {
        if (!form.configListId) {
          setError('Select a Config dropdown list.');
          return;
        }
        options = getConfigListOptions(form.configListId);
        if (options.length === 0) {
          setError('Selected Config list has no options.');
          return;
        }
      } else if (optionsSource === 'table') {
        if (!form.lookupTable || !form.lookupColumn) {
          setError('Choose the table and column to read options from.');
          return;
        }
      } else if (optionsSource === 'userTags') {
        if (!Array.isArray(form.userTagIds) || form.userTagIds.length === 0) {
          setError('Select at least one tag. The dropdown will list people with those tags.');
          return;
        }
      } else {
        options = parseOptions(form.optionsText);
        if (options.length === 0) {
          setError('Add at least one option (one per line).');
          return;
        }
      }
    }

    if (form.dataType === 'linked' && (!form.linkedFieldKey || !form.linkedColumn)) {
      setError('Choose the field to read from and which of its columns to show.');
      return;
    }

    if (form.dataType === 'fromExam') {
      if (!examFieldOptions.length) {
        setError('“From exam” is only available on a center list (needs exam fields).');
        return;
      }
      if (!form.examFieldKey) {
        setError('Choose which exam field to show on every center row.');
        return;
      }
    }

    if (needsFormula && !form.formula.trim()) {
      setError('Formula expression is required.');
      return;
    }

    if (form.dataType === 'phone' && form.phoneValidation?.mode === 'custom') {
      const pattern = String(form.phoneValidation.pattern || '').trim();
      if (!pattern) {
        setError('Enter a custom regex pattern for phone validation.');
        return;
      }
      if (!isValidRegexPattern(pattern)) {
        setError('Custom phone regex is invalid.');
        return;
      }
    }

    // Key is locked after create — editing keeps the existing key forever
    const existing = isEditing ? fields.find((f) => f.id === form.id) : null;
    const key = isEditing
      ? existing?.key || normalizeFieldKey(form.key) || slugifyKey(label)
      : normalizeFieldKey(form.key) || slugifyKey(label);

    if (!isValidFieldKey(key)) {
      setError('Key must start with a letter and use only a–z, 0–9, underscore.');
      return;
    }

    // Reserved keys only block new fields (editing keeps the existing key).
    if (!isEditing && (key === 'id' || key.startsWith('sys_') || reservedKeys.includes(key))) {
      setError('This key is reserved. Please choose another.');
      return;
    }

    const duplicateKey = fields.some((f) => f.id !== form.id && f.key === key);
    const duplicateLabel = fields.some(
      (f) => f.id !== form.id && f.label.toLowerCase() === label.toLowerCase(),
    );
    if (duplicateKey) {
      setError('A field with this key already exists.');
      return;
    }
    if (duplicateLabel) {
      setError('A field with this label already exists.');
      return;
    }

    // Dropdown / Smart pick = one value; Multiselect dropdown / Tags = many.
    const allowMultiple =
      form.dataType === 'multiselect' || form.dataType === 'tags'
        ? true
        : form.dataType === 'dropdown' || form.dataType === 'status' || form.dataType === 'smartPick'
          ? false
          : isChoiceField
            ? Boolean(form.allowMultiple)
            : false;
    const canLinkDate = DATE_LINK_TYPES.has(form.dataType);

    const phoneValidation =
      form.dataType === 'phone'
        ? {
          mode: form.phoneValidation?.mode || 'none',
          pattern:
            form.phoneValidation?.mode === 'custom'
              ? String(form.phoneValidation.pattern || '').trim()
              : '',
          message: String(form.phoneValidation?.message || '').trim(),
        }
        : undefined;

    const canAadhaar = form.dataType === 'aadhaar';
    const aadhaarValidation = canAadhaar
      ? {
          enabled: true,
          statusFieldKey: String(form.aadhaarValidation?.statusFieldKey || '').trim(),
          validValue: String(form.aadhaarValidation?.validValue || 'Valid').trim() || 'Valid',
          invalidValue: String(form.aadhaarValidation?.invalidValue || 'Not Valid').trim() || 'Not Valid',
        }
      : undefined;
    if (aadhaarValidation && !aadhaarValidation.statusFieldKey) {
      setError('Pick the Valid / Not Valid column for Aadhaar check.');
      return;
    }
    if (
      aadhaarValidation &&
      !fields.some((f) => f.key === aadhaarValidation.statusFieldKey && f.id !== form.id)
    ) {
      setError('Valid / Not Valid column must be another field on this page.');
      return;
    }

    const supportsDefault =
      needsOptions &&
      (optionsSource === 'manual' || optionsSource === 'config') &&
      !(form.autoFill && form.autoFill !== 'none');
    let defaultValue = supportsDefault ? String(form.defaultValue || '').trim() : '';
    if (defaultValue) {
      const optionList =
        optionsSource === 'config' ? getConfigListOptions(form.configListId) : options;
      if (!optionList.includes(defaultValue)) defaultValue = '';
    }

    const isSequence = form.dataType === 'sequence';
    const sequence = isSequence
      ? normalizeSequenceConfig(form.sequence || emptySequenceConfig())
      : undefined;

    const payload = {
      label,
      key,
      dataType: form.dataType,
      required:
        form.dataType === 'linked' ||
          form.dataType === 'fromExam' ||
          isSequence ||
          (form.autoFill && form.autoFill !== 'none')
          ? false
          : form.required,
      filterAsList: Boolean(form.filterAsList),
      linkedFrom:
        form.dataType === 'linked' ? { fieldKey: form.linkedFieldKey, column: form.linkedColumn } : undefined,
      examFieldKey: form.dataType === 'fromExam' ? form.examFieldKey : undefined,
      scheduleRole:
        DATE_LINK_TYPES.has(form.dataType) && (form.scheduleRole === 'start' || form.scheduleRole === 'end')
          ? form.scheduleRole
          : undefined,
      ...(allowUnique
        ? {
            unique: isSequence
              ? true
              : UNIQUE_FIELD_TYPES.has(form.dataType) && Boolean(form.unique),
          }
        : {}),
      options: optionsSource === 'manual' ? options : [],
      optionsSource,
      configListId: optionsSource === 'config' ? form.configListId : '',
      userTagIds: optionsSource === 'userTags' ? (form.userTagIds || []).map(String) : [],
      lookupGroup: optionsSource === 'table' ? fields.find((f) => f.id === form.id)?.lookupGroup : undefined,
      tableSource:
        optionsSource === 'table'
          ? {
            table: form.lookupTable,
            column: form.lookupColumn,
            ...(form.lookupDetail ? { detailColumn: form.lookupDetail } : {}),
          }
          : undefined,
      allowMultiple,
      formula: needsFormula ? form.formula.trim() : undefined,
      summary: form.dataType === 'summary' ? existing?.summary : undefined,
      autoFill: isSequence ? 'none' : form.autoFill || 'none',
      layout: form.layout || 'full',
      sameAsFieldKey: canLinkDate ? form.sameAsFieldKey || '' : '',
      sameAsDefaultOn: canLinkDate ? form.sameAsDefaultOn !== false : true,
      ...(defaultValue
        ? { defaultValue: allowMultiple ? [defaultValue] : defaultValue }
        : { defaultValue: undefined }),
      ...(phoneValidation ? { phoneValidation } : { phoneValidation: undefined }),
      ...(aadhaarValidation ? { aadhaarValidation } : { aadhaarValidation: undefined }),
      ...(sequence ? { sequence } : { sequence: undefined }),
    };

    const savedField = isEditing
      ? { ...fields.find((f) => f.id === form.id), ...payload }
      : {
        id: `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        ...payload,
        order: fields.length + 1,
      };
    let base = isEditing ? fields.map((f) => (f.id === form.id ? savedField : f)) : [...fields, savedField];
    // Only one Schedule start / Schedule end across the field list.
    if (payload.scheduleRole === 'start' || payload.scheduleRole === 'end') {
      base = base.map((f) =>
        f.id !== savedField.id && f.scheduleRole === payload.scheduleRole
          ? { ...f, scheduleRole: undefined }
          : f,
      );
    }
    // Linked / “fill from same row” fields are managed in Groups — not from this editor.
    onChange(base);
    closeEditor();
  };
}
