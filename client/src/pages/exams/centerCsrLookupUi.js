import {
  CENTER_CSR_LOOKUP_DEFAULT_MATCH,
  DEVICE_MASTER_VIEWS,
  deviceMasterViewLabel,
  normalizeLookupFrom,
  normalizeLookupMatch,
} from '@exam-view/shared';
import { apiClient } from '../../api/client';

/** Device Master tabs Lookup can read from (not Center-CSR itself). */
export const LOOKUP_SOURCE_VIEW_OPTIONS = DEVICE_MASTER_VIEWS.filter(
  (v) => v.key !== 'center-csr-matching',
).map((v) => ({ value: v.key, label: v.label }));

/** Local Center-CSR keys used in the default join (shown as Match-from). */
export const LOOKUP_LOCAL_MATCH_OPTIONS = [
  { value: 'center_code', label: 'Center Code' },
  { value: 'exam_date', label: 'Exam Date' },
  { value: 'exam_shift', label: 'Exam Shift' },
  { value: 'client_code', label: 'Client Code' },
];

export const lookupSourceViewLabel = (view) => deviceMasterViewLabel(view) || String(view || '');

export const lookupChipText = (lookupFrom) => {
  const cfg = normalizeLookupFrom(lookupFrom);
  if (!cfg) return 'Pick source…';
  const matchEntries = Object.entries(cfg.match || {});
  const primary =
    matchEntries.find(([k]) => k === 'center_code' || k === 'client_code') ||
    matchEntries[0] ||
    ['center_code', CENTER_CSR_LOOKUP_DEFAULT_MATCH.center_code];
  return `${lookupSourceViewLabel(cfg.view)} · ${primary[0]}→${primary[1]} · ${cfg.column}`;
};

/** Build match map from UI: store only the selected local→source pair (date/shift optional at resolve time). */
export const buildLookupMatchFromUi = ({ localKey = 'center_code', sourceKey = '', previous = null } = {}) => {
  const local = String(localKey || 'center_code').trim() || 'center_code';
  const prev = normalizeLookupMatch(previous);
  const source =
    String(sourceKey || '').trim() ||
    prev[local] ||
    CENTER_CSR_LOOKUP_DEFAULT_MATCH[local] ||
    local;
  return { [local]: source };
};

/** Load field defs for a Device Master tab (Param uses /devices/config). */
export const fetchLookupSourceFields = async (view) => {
  const key = String(view || '').trim();
  if (!key) return [];
  if (key === 'devices') {
    const res = await apiClient.get('/devices/config');
    const data = res.data?.data || res.data || {};
    return Array.isArray(data.fields) ? data.fields : [];
  }
  const res = await apiClient.get(`/devices/tabs/${encodeURIComponent(key)}/fields`);
  const data = res.data?.data || res.data || {};
  return Array.isArray(data.fields) ? data.fields : [];
};

export const lookupColumnOptions = (fields = []) =>
  (Array.isArray(fields) ? fields : [])
    .filter((f) => f?.key)
    .map((f) => ({ value: f.key, label: f.label || f.key }));
