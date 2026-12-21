import { useCallback, useMemo, useState } from 'react';
import {
  DATE_LINK_TYPES,
  buildSameAsFlags,
} from './examFieldTypes';
import {
  buildEmptyForm,
  validateFormFields,
} from './examTableHelpers';
import { groupSyncPatch, isFromExamField, isLinkedField, isTableSourceField } from './tableLookupApi';
import { apiErrorMessage, createExamRow } from './examTableApi';
import { ExamCustomFieldInput } from './ExamCustomFieldInput';
import {
  UNIQUE_COMPOSITE_MATCH_KEY,
  normalizeUniqueRowKeys,
  uniqueRowKeysLabel,
} from './examUniqueRows';

export function useExamExploreCreateForm({
  examId,
  view,
  fields,
  exam,
  createFields,
  examSourceFields = [],
  uniqueRowKeys,
  rows,
  setRowsCache,
  rowsPageKey,
  setMessage,
}) {
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [form, setForm] = useState({});
  const [sameAsFlags, setSameAsFlags] = useState({});
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openCreate = useCallback(() => {
    setFormError('');
    setForm(buildEmptyForm(fields));
    setSameAsFlags(buildSameAsFlags(fields));
    setIsCreateOpen(true);
  }, [fields]);

  const handleFieldChange = useCallback(
    (key, value) => {
      setForm((prev) => {
        const next = { ...prev, [key]: value, ...groupSyncPatch(fields, key, value) };
        fields.forEach((f) => {
          if (f.sameAsFieldKey === key && DATE_LINK_TYPES.has(f.dataType) && sameAsFlags[f.key]) {
            next[f.key] = value;
          }
        });
        return next;
      });
      if (formError) setFormError('');
    },
    [fields, sameAsFlags, formError],
  );

  const handleSameAsToggle = useCallback(
    (fieldKey, checked) => {
      setSameAsFlags((prev) => ({ ...prev, [fieldKey]: checked }));
      if (!checked) return;
      const field = fields.find((f) => f.key === fieldKey);
      if (field?.sameAsFieldKey) {
        setForm((prev) => ({ ...prev, [fieldKey]: prev[field.sameAsFieldKey] ?? '' }));
      }
    },
    [fields],
  );

  const handleSubmit = useCallback(
    async (e) => {
      e.preventDefault();
      const validationError = validateFormFields(createFields, form);
      if (validationError) {
        setFormError(validationError);
        return;
      }
      setSubmitting(true);
      setFormError('');
      try {
        const values = { ...form };
        fields.forEach((f) => {
          if (isFromExamField(f) || isLinkedField(f)) delete values[f.key];
        });
        const created = await createExamRow(examId, values, view);
        setRowsCache(examId, (prev) => [created, ...prev], rowsPageKey);
        setIsCreateOpen(false);
        setMessage('Center added');
      } catch (err) {
        setFormError(apiErrorMessage(err, 'Could not save the center. Please try again.'));
      } finally {
        setSubmitting(false);
      }
    },
    [createFields, form, fields, examId, view, setRowsCache, rowsPageKey, setMessage],
  );

  const importMatchKeys = useMemo(() => {
    const importable = createFields.filter(
      (f) =>
        !(f.autoFill && f.autoFill !== 'none') &&
        f.dataType !== 'formula' &&
        f.dataType !== 'composite' &&
        !isLinkedField(f) &&
        !isFromExamField(f) &&
        !isTableSourceField(f),
    );
    const byKey = new Map(importable.map((f) => [f.key, { key: f.key, label: f.label || f.key }]));
    const uniqueKeys = normalizeUniqueRowKeys(uniqueRowKeys);
    // Op/Guard Unique keys are often shared/auto — still offer them for Match on.
    uniqueKeys.forEach((k) => {
      if (byKey.has(k)) return;
      const field = (fields || []).find((f) => f.key === k);
      byKey.set(k, { key: k, label: field?.label || k });
    });
    const list = [...byKey.values()];
    if (uniqueKeys.length > 1) {
      list.unshift({
        key: UNIQUE_COMPOSITE_MATCH_KEY,
        label: uniqueRowKeysLabel(fields, uniqueKeys) || 'Unique keys',
      });
    }
    return list;
  }, [createFields, uniqueRowKeys, fields]);

  const importDefaultMatchKey = useMemo(() => {
    const keys = new Set(importMatchKeys.map((m) => m.key));
    const uniqueKeys = normalizeUniqueRowKeys(uniqueRowKeys);
    if (uniqueKeys.length > 1 && keys.has(UNIQUE_COMPOSITE_MATCH_KEY)) {
      return UNIQUE_COMPOSITE_MATCH_KEY;
    }
    const fromUnique = uniqueKeys.find((k) => keys.has(k));
    if (fromUnique) return fromUnique;
    const byCode = importMatchKeys.find((m) => /code/i.test(`${m.key} ${m.label}`));
    return byCode?.key || importMatchKeys[0]?.key || '';
  }, [importMatchKeys, uniqueRowKeys]);

  const importExistingRows = useMemo(
    () =>
      (rows || []).map((r) => ({
        id: String(r.id),
        values: r.values && typeof r.values === 'object' ? r.values : {},
      })),
    [rows],
  );

  const fieldByKey = useMemo(() => Object.fromEntries(fields.map((f) => [f.key, f])), [fields]);

  const renderFieldInput = useCallback(
    (field) => {
      const source = field.sameAsFieldKey ? fieldByKey[field.sameAsFieldKey] : null;
      return (
        <ExamCustomFieldInput
          key={field.id}
          field={field}
          value={form[field.key]}
          onChange={(val) => handleFieldChange(field.key, val)}
          sameAsChecked={Boolean(sameAsFlags[field.key])}
          sameAsSourceLabel={source?.label || ''}
          linkedSourceField={field.linkedFrom ? fieldByKey[field.linkedFrom.fieldKey] : null}
          linkedSourceValue={field.linkedFrom ? form[field.linkedFrom.fieldKey] : undefined}
          examValue={exam?.values?.[field.examFieldKey]}
          examSourceDataType={
            examSourceFields.find((f) => f.key === field.examFieldKey)?.dataType
          }
          onSameAsToggle={
            field.sameAsFieldKey ? (checked) => handleSameAsToggle(field.key, checked) : undefined
          }
        />
      );
    },
    [fieldByKey, form, sameAsFlags, exam, examSourceFields, handleFieldChange, handleSameAsToggle],
  );

  return {
    isCreateOpen,
    setIsCreateOpen,
    formError,
    submitting,
    openCreate,
    handleSubmit,
    renderFieldInput,
    importMatchKeys,
    importDefaultMatchKey,
    importExistingRows,
  };
}