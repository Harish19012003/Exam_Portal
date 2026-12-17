import {
  DEFAULT_DEVICE_MASTER_VIEW,
  DEFAULT_EXAM_VIEW,
  deviceMasterViewLabel,
  examViewLabel,
  isDeviceMasterViewKey,
} from '@exam-view/shared';

export const newAggregateRule = (op = 'count') => ({
  id: `agg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  op,
  targetKey: '',
  sourceKey: '',
  whereKey: '',
  whereOp: 'eq',
  whereValue: '',
  whereFormula: '',
});

export const formulaForWhereKey = (whereKey, ...fieldLists) => {
  const key = String(whereKey || '').trim();
  if (!key) return '';
  for (const list of fieldLists) {
    const f = (Array.isArray(list) ? list : []).find((x) => x?.key === key);
    if (f?.dataType === 'formula' && String(f.formula || '').trim()) {
      return String(f.formula).trim();
    }
  }
  return '';
};

export const pageLabel = (view) => {
  const key = String(view || '').trim();
  if (isDeviceMasterViewKey(key)) return deviceMasterViewLabel(key);
  return examViewLabel(key || DEFAULT_EXAM_VIEW);
};

export const presetLabel = (p) => {
  const name = p.name || p.serviceValue || 'Untitled';
  const page = pageLabel(p.view || (p.serviceValue ? DEFAULT_EXAM_VIEW : DEFAULT_DEVICE_MASTER_VIEW));
  return p.serviceValue ? `${name} · ${p.serviceValue} · ${page}` : `${name} · ${page}`;
};

/** Deduplicate select options by value — duplicate keys break React list updates / search. */
export const uniqueSelectOptions = (list = []) => {
  const seen = new Set();
  const out = [];
  for (const opt of list) {
    const value = String(opt?.value || '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push({ ...opt, value });
  }
  return out;
};