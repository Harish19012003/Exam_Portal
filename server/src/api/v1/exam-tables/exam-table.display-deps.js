/**
 * Keys that must stay in slim row payloads so client-side paint can work
 * (combined / summary / similar display-only columns).
 */

const addKey = (set, key) => {
  const k = String(key || '').trim();
  if (k) set.add(k);
};

const addKeys = (set, keys) => {
  (Array.isArray(keys) ? keys : []).forEach((key) => addKey(set, key));
};

/**
 * @param {object[]} fields Tab field defs (may include combined / summary).
 * @returns {Set<string>} Extra value keys to keep alongside the tab’s own columns.
 */
export const collectDisplayDependencyKeys = (fields = []) => {
  const keys = new Set();
  (Array.isArray(fields) ? fields : []).forEach((field) => {
    if (!field || typeof field !== 'object') return;
    const dataType = String(field.dataType || '').trim();

    if (dataType === 'combined') {
      addKeys(keys, field.combine?.keys);
      return;
    }

    if (dataType === 'summary') {
      const summary = field.summary && typeof field.summary === 'object' ? field.summary : null;
      if (!summary) return;
      // This row must still carry match columns so summary can find source rows.
      addKeys(keys, summary.matchKeys);
    }
  });
  return keys;
};
