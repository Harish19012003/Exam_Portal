import {
  DATE_SHIFT_ALL_DAY_KEY,
  FOCUS_MAX_ALL_DAY_COLUMN_KEY,
  FOCUS_TOTAL_CENTER_COLUMN_KEY,
} from './dateShiftsConfig';

/** Per field key → roles in Unique import (unique key / count target / sum target or source). */
export function buildUniqueRoleByKey(activeUniqueKeys, activeUniqueAggregates) {
  const map = new Map();
  const add = (key, role) => {
    const k = String(key || '').trim();
    if (!k) return;
    const prev = map.get(k) || [];
    if (!prev.includes(role)) map.set(k, [...prev, role]);
  };
  activeUniqueKeys.forEach((k, i) => add(k, `unique · ${i + 1}`));
  let hasCount = false;
  let hasAllDaySum = false;
  activeUniqueAggregates.forEach((rule) => {
    if (rule.op === 'count') {
      hasCount = true;
      add(rule.targetKey, 'count');
    }
    if (rule.op === 'sum') {
      add(rule.targetKey, 'sum');
      if (rule.sourceKey) add(rule.sourceKey, 'sum src');
      if (
        rule.sourceKey === DATE_SHIFT_ALL_DAY_KEY ||
        /allday/i.test(String(rule.sourceKey || ''))
      ) {
        hasAllDaySum = true;
      }
    }
    if (rule.whereKey) add(rule.whereKey, 'where');
  });
  if (hasCount) add(FOCUS_TOTAL_CENTER_COLUMN_KEY, 'date count');
  if (hasAllDaySum) add(FOCUS_MAX_ALL_DAY_COLUMN_KEY, 'date max');
  return map;
}