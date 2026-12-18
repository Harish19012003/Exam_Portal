import { CENTER_CODE_KEY } from '@exam-view/shared';

/** Popup field presentation: dense cards (grid) or label/value rows (list). */
export const CENTER_INFO_LAYOUTS = ['grid', 'list'];

/**
 * Per-tab / preset feature: which fields show when Center Code is clicked.
 * fieldKeys are fully dynamic — any keys from that page's fields (not a fixed catalog).
 */
export const normalizeCenterInfoPopup = (raw) => {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const seen = new Set();
  const fieldKeys = [];
  const list = Array.isArray(src.fieldKeys) ? src.fieldKeys : [];
  for (const item of list) {
    const key = String(item || '').trim();
    if (!key || key === CENTER_CODE_KEY || seen.has(key)) continue;
    seen.add(key);
    fieldKeys.push(key);
  }
  const layoutRaw = String(src.layout || 'grid').trim().toLowerCase();
  const layout = CENTER_INFO_LAYOUTS.includes(layoutRaw) ? layoutRaw : 'grid';
  // In grid layout, these keys span the full row; remaining fields stay 2-col.
  const allowed = new Set(fieldKeys);
  const fullSeen = new Set();
  const fullRowKeys = [];
  const fullList = Array.isArray(src.fullRowKeys) ? src.fullRowKeys : [];
  for (const item of fullList) {
    const key = String(item || '').trim();
    if (!key || !allowed.has(key) || fullSeen.has(key)) continue;
    fullSeen.add(key);
    fullRowKeys.push(key);
  }
  return {
    enabled: Boolean(src.enabled),
    fieldKeys,
    layout,
    fullRowKeys,
  };
};

/** True when Center Code should render as a link and open the info modal. */
export const isCenterInfoPopupActive = (features) => {
  const cfg = normalizeCenterInfoPopup(features?.centerInfoPopup);
  return Boolean(cfg.enabled && cfg.fieldKeys.length);
};

/** Resolve ordered { key, label, value } rows for the modal from a table row + field defs. */
export const buildCenterInfoEntries = (row, fields = [], fieldKeys = []) => {
  const values =
    row?.values && typeof row.values === 'object' && !Array.isArray(row.values)
      ? row.values
      : row && typeof row === 'object'
        ? row
        : {};
  const labelByKey = new Map(
    (Array.isArray(fields) ? fields : [])
      .filter((f) => f?.key)
      .map((f) => [String(f.key), String(f.label || f.key)]),
  );
  const keys = Array.isArray(fieldKeys) ? fieldKeys : [];
  return keys
    .map((key) => {
      const k = String(key || '').trim();
      if (!k) return null;
      const raw = values[k];
      let value = '';
      if (Array.isArray(raw)) {
        value = raw.map((v) => String(v ?? '').trim()).filter(Boolean).join(', ');
      } else if (raw != null) {
        value = String(raw).trim();
      }
      return {
        key: k,
        label: labelByKey.get(k) || k.replace(/_/g, ' '),
        value,
        blank: !value,
      };
    })
    .filter(Boolean);
};

export const centerCodeFromRow = (row) => {
  const values =
    row?.values && typeof row.values === 'object' && !Array.isArray(row.values)
      ? row.values
      : row && typeof row === 'object'
        ? row
        : {};
  return String(values[CENTER_CODE_KEY] ?? '').trim();
};
