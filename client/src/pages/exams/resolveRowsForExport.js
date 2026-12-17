/**
 * Paint display labels onto table rows for CSV / Excel / PDF export.
 * User-tag fields and table-lookup fields store ids; the UI shows names via
 * useAssigneeDisplayRows / useLookupDisplayRows — export must do the same.
 */
import { resolveAssignableUsers } from './assigneeApi';
import { seedAssigneeLabels } from '../../components/DynamicTable/editors/assigneeLabels';
import {
  MISSING_LABEL,
  isLinkedField,
  isTableSourceField,
  isUserTagsField,
  linkedFieldsOf,
  lookupText,
  resolveLookupRows,
} from './tableLookupApi';

const idsOf = (value) =>
  (Array.isArray(value) ? value : value ? [value] : []).map(String).filter(Boolean);

const looksLikeId = (value) => {
  const s = String(value || '').trim();
  if (!s) return false;
  if (/^[a-f0-9]{24}$/i.test(s)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return true;
  return false;
};

const formatAssignee = (u, id) => {
  if (!u) return MISSING_LABEL;
  if (typeof u !== 'object') return String(u || id);
  return [u.name || u.email, u.user_code].filter(Boolean).join(' · ') || String(id);
};

/**
 * @param {object[]} rows — DynamicTable rows (`{ rowId, values, rawValues? }`)
 * @param {object[]} fields — exam / table field defs
 * @returns {Promise<object[]>}
 */
export async function resolveRowsForExport(rows, fields = []) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return list;

  const assigneeFields = (fields || []).filter(isUserTagsField);
  const sourceFields = (fields || []).filter(isTableSourceField);
  const linked = (fields || []).filter(isLinkedField);

  if (!assigneeFields.length && !sourceFields.length && !linked.length) {
    return list;
  }

  // ── Collect ids ────────────────────────────────────────────────────
  const assigneeIds = new Set();
  assigneeFields.forEach((f) => {
    list.forEach((r) => {
      const raw = r.rawValues?.[f.key] ?? r.values?.[f.key];
      idsOf(raw).forEach((id) => {
        if (looksLikeId(id)) assigneeIds.add(id);
      });
    });
  });

  const lookupWanted = {};
  sourceFields.forEach((f) => {
    const set = new Set();
    list.forEach((r) => {
      [r.rawValues?.[f.key], r.values?.[f.key]].forEach((raw) => {
        if (raw == null || raw === '') return;
        idsOf(raw).forEach((id) => {
          if (looksLikeId(id)) set.add(id);
        });
      });
    });
    lookupWanted[f.key] = {
      ids: [...set],
      columns: [...new Set(linkedFieldsOf(fields, f.key).map((l) => l.linkedFrom.column))],
    };
  });

  // ── Resolve in parallel ────────────────────────────────────────────
  const [assigneeMap, ...lookupMaps] = await Promise.all([
    assigneeIds.size ? resolveAssignableUsers([...assigneeIds]) : Promise.resolve({}),
    ...sourceFields.map(async (f) => {
      const { ids, columns } = lookupWanted[f.key] || { ids: [], columns: [] };
      if (!ids.length) return { key: f.key, found: {} };
      const chunk = ids.slice(0, 2000);
      const found = await resolveLookupRows({
        ...f.tableSource,
        columns,
        ids: chunk,
      });
      return { key: f.key, found: found && typeof found === 'object' ? found : {} };
    }),
  ]);

  if (assigneeMap && typeof assigneeMap === 'object') {
    seedAssigneeLabels(assigneeMap);
  }

  const resolvedBySource = {};
  lookupMaps.forEach((m) => {
    if (m?.key) resolvedBySource[m.key] = m.found || {};
  });

  // ── Paint ──────────────────────────────────────────────────────────
  return list.map((row) => {
    const values = { ...(row.values || {}) };
    const rawBase = row.rawValues || row.values || {};

    assigneeFields.forEach((f) => {
      const candidate = rawBase?.[f.key] ?? values[f.key];
      const ids = idsOf(candidate).filter(looksLikeId);
      if (!ids.length) return;
      const text = ids.map((id) => formatAssignee(assigneeMap?.[id], id));
      const multi = f.dataType === 'multiselect' || f.dataType === 'tags';
      values[f.key] = multi ? text : text[0];
    });

    sourceFields.forEach((f) => {
      const raw = rawBase?.[f.key] ?? values[f.key];
      if (raw != null && !Array.isArray(raw) && !looksLikeId(raw)) return; // already a label
      const ids = idsOf(raw).filter(looksLikeId);
      if (!ids.length) return;
      const col = f.tableSource?.column;
      const text = ids.map((id) => {
        const hit = resolvedBySource[f.key]?.[id];
        if (!hit) return MISSING_LABEL;
        if (col && hit.values && hit.values[col] != null && hit.values[col] !== '') {
          return String(hit.values[col]);
        }
        return lookupText(hit) || MISSING_LABEL;
      });
      values[f.key] = Array.isArray(raw) ? text : text[0];
    });

    linked.forEach((l) => {
      const srcKey = l.linkedFrom.fieldKey;
      const [id] = idsOf(rawBase?.[srcKey] ?? values[srcKey]).filter(looksLikeId);
      if (!id) {
        values[l.key] = '';
        return;
      }
      const hit = resolvedBySource[srcKey]?.[id];
      values[l.key] = hit ? hit.values?.[l.linkedFrom.column] ?? '' : MISSING_LABEL;
    });

    return { ...row, values, rawValues: rawBase };
  });
}
