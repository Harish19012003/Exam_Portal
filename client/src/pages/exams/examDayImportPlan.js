/**
 * Exam Day Bulk-import column checklist (extracted from examDayExpand.js).
 */
import {
  EXAM_DATE_KEY,
  EXAM_DAY_STATUS_OPTIONS,
  MAX_DAY_N_KEY,
  MAX_STATUS_KEY,
} from '@exam-view/shared';
import {
  buildMaxStatusFormula,
  examDayShiftFirstTKey,
  examDayShiftLastTKey,
  examDayShiftReachedKey,
  examDayShiftStatusKey,
  examDayShiftSuggestions,
  matchExamDayShiftField,
  matchExamDayShiftFirstTField,
  matchExamDayShiftLastTField,
  matchExamDayShiftReachedField,
  matchExamDayShiftStatusField,
  matchMaxStatusField,
} from './examDayExpand';

const resolveMaxDayFieldKey = (fields) => {
  const list = Array.isArray(fields) ? fields : [];
  if (list.some((f) => f?.key === MAX_DAY_N_KEY)) return MAX_DAY_N_KEY;
  const byLabel = list.find((f) => /max\s*day/i.test(String(f?.label || '')));
  return byLabel?.key || '';
};

const fieldHasKey = (fields, key) =>
  (Array.isArray(fields) ? fields : []).some((f) => String(f?.key || '').trim() === key);

const fieldMatchesExamDate = (fields) => {
  if (fieldHasKey(fields, EXAM_DATE_KEY)) {
    return (fields || []).find((f) => f.key === EXAM_DATE_KEY) || null;
  }
  return (
    (fields || []).find((f) => f?.dataType === 'date' || f?.dataType === 'datetime') || null
  );
};

export const getExamDayImportFieldPlan = ({
  fields = [],
  centerListDateShifts = null,
  hiddenShiftIds = null,
} = {}) => {
  const list = Array.isArray(fields) ? fields : [];
  const hidden = hiddenShiftIds instanceof Set ? hiddenShiftIds : new Set(hiddenShiftIds || []);
  const shiftSuggestions = examDayShiftSuggestions(centerListDateShifts).filter(
    (s) => !hidden.has(String(s.id)),
  );
  const items = [];
  const statusKeys = [];
  const statusRollups = [];

  const examDateField = fieldMatchesExamDate(list);
  items.push({
    id: 'exam_date',
    role: 'examDate',
    required: true,
    label: 'Exam Date',
    key: EXAM_DATE_KEY,
    dataType: 'date',
    present: Boolean(examDateField),
    matchedKey: examDateField?.key || '',
    hint: 'Filled from each Center list exam date',
  });

  shiftSuggestions.forEach((shift) => {
    const matched = matchExamDayShiftField(list, shift);
    items.push({
      id: `shift_${shift.id}`,
      role: 'shift',
      required: true,
      label: shift.label,
      key: shift.key,
      dataType: 'number',
      examDayShiftId: shift.id,
      present: Boolean(matched),
      matchedKey: matched?.key || '',
      hint: `Requested count from Center list “${shift.label}” for that date`,
    });

    const reachedMatched = matchExamDayShiftReachedField(list, shift);
    items.push({
      id: `shift_reached_${shift.id}`,
      role: 'shiftReached',
      required: true,
      label: `${shift.label} Reached`,
      key: examDayShiftReachedKey(shift),
      dataType: 'number',
      examDayShiftId: shift.id,
      present: Boolean(reachedMatched),
      matchedKey: reachedMatched?.key || '',
      hint: `Actual reached count for ${shift.label} (drives status + First/Last T.)`,
    });

    const statusMatched = matchExamDayShiftStatusField(list, shift);
    const statusKey = statusMatched?.key || examDayShiftStatusKey(shift);
    const countKey = matched?.key || shift.key;
    statusKeys.push(statusKey);
    statusRollups.push({ statusKey, countKey });
    items.push({
      id: `shift_status_${shift.id}`,
      role: 'shiftStatus',
      required: true,
      label: `${shift.label} status`,
      key: examDayShiftStatusKey(shift),
      dataType: 'status',
      options: [...EXAM_DAY_STATUS_OPTIONS],
      examDayShiftId: shift.id,
      present: Boolean(statusMatched),
      matchedKey: statusMatched?.key || '',
      hint: `Auto · blank when Requested 0 (ignored by Max Status); else Reached vs Requested for ${shift.label}`,
    });

    const firstTMatched = matchExamDayShiftFirstTField(list, shift);
    items.push({
      id: `shift_first_t_${shift.id}`,
      role: 'shiftFirstT',
      required: true,
      label: `${shift.label} First T.`,
      key: examDayShiftFirstTKey(shift),
      dataType: 'datetime',
      examDayShiftId: shift.id,
      present: Boolean(firstTMatched),
      matchedKey: firstTMatched?.key || '',
      hint: `Set once when ${shift.label} Reached is first filled (kept on clear)`,
    });

    const lastTMatched = matchExamDayShiftLastTField(list, shift);
    items.push({
      id: `shift_last_t_${shift.id}`,
      role: 'shiftLastT',
      required: true,
      label: `${shift.label} Last T.`,
      key: examDayShiftLastTKey(shift),
      dataType: 'datetime',
      examDayShiftId: shift.id,
      present: Boolean(lastTMatched),
      matchedKey: lastTMatched?.key || '',
      hint: `Updated every time ${shift.label} Reached changes (including clear)`,
    });
  });

  const maxDayKey = resolveMaxDayFieldKey(list);
  const maxField = maxDayKey ? list.find((f) => f.key === maxDayKey) : null;
  items.push({
    id: 'max_day_n',
    role: 'maxDayN',
    required: false,
    label: 'Max Day N',
    key: MAX_DAY_N_KEY,
    dataType: 'number',
    present: Boolean(maxField),
    matchedKey: maxField?.key || '',
    hint: 'Optional · copied Max Day N (skip import when 0)',
  });

  const maxStatusField = matchMaxStatusField(list);
  const maxStatusFormula = buildMaxStatusFormula(statusRollups);
  items.push({
    id: 'max_status',
    role: 'maxStatus',
    required: true,
    label: 'Max Status',
    key: MAX_STATUS_KEY,
    dataType: 'formula',
    formula: maxStatusFormula,
    present: Boolean(maxStatusField),
    matchedKey: maxStatusField?.key || '',
    hint: 'Read-only · rolls up active shifts only (Requested > 0); ignores zero-count shifts',
  });

  const missing = items.filter((it) => it.required && !it.present);
  return {
    items,
    missing,
    ready: missing.length === 0,
    shiftSuggestions,
    statusKeys,
    statusRollups,
    maxStatusFormula,
  };
};

export const buildMissingExamDayImportFields = ({
  fields = [],
  centerListDateShifts = null,
  hiddenShiftIds = null,
} = {}) => {
  const plan = getExamDayImportFieldPlan({ fields, centerListDateShifts, hiddenShiftIds });
  const usedKeys = new Set(
    (Array.isArray(fields) ? fields : []).map((f) => String(f?.key || '').trim()).filter(Boolean),
  );
  const out = [];
  const statusKeyByShiftId = new Map();

  plan.items.forEach((it) => {
    if (it.role === 'shiftStatus' && it.present && it.matchedKey) {
      statusKeyByShiftId.set(it.examDayShiftId || it.id, it.matchedKey);
    }
  });

  plan.items.forEach((it) => {
    if (it.present) return;
    let key = it.key;
    if (usedKeys.has(key)) {
      let n = 2;
      while (usedKeys.has(`${key}_${n}`)) n += 1;
      key = `${key}_${n}`;
    }
    usedKeys.add(key);
    if (it.role === 'shiftStatus') {
      statusKeyByShiftId.set(it.examDayShiftId || it.id, key);
    }
    out.push({
      label: it.label,
      key,
      dataType: it.dataType,
      required: false,
      layout: 'full',
      autoFill: 'none',
      ...(it.examDayShiftId ? { examDayShiftId: it.examDayShiftId } : {}),
      examDayImportRole: it.role,
      ...(Array.isArray(it.options) && it.options.length
        ? { options: it.options, optionsSource: 'manual', optionsText: it.options.join(', ') }
        : {}),
      ...(it.role === 'maxStatus' ? { formula: '', resultType: 'text' } : {}),
    });
  });

  const statusRollups = plan.items
    .filter((it) => it.role === 'shiftStatus')
    .map((it) => {
      const shiftId = it.examDayShiftId;
      const statusKey = statusKeyByShiftId.get(shiftId) || it.matchedKey || it.key;
      const countItem = plan.items.find(
        (x) => x.role === 'shift' && x.examDayShiftId === shiftId,
      );
      const countKey = countItem?.matchedKey || countItem?.key || '';
      return statusKey ? { statusKey, countKey } : null;
    })
    .filter(Boolean);
  const formula = buildMaxStatusFormula(statusRollups);

  const maxInOut = out.find((d) => d.examDayImportRole === 'maxStatus');
  if (maxInOut) {
    maxInOut.formula = formula;
  } else {
    const existingMax = matchMaxStatusField(fields);
    if (existingMax?.key) {
      out.push({
        label: existingMax.label || 'Max Status',
        key: existingMax.key,
        dataType: 'formula',
        formula,
        resultType: 'text',
        required: false,
        layout: 'full',
        autoFill: 'none',
        examDayImportRole: 'maxStatus',
        updateExisting: true,
      });
    }
  }

  return out;
};