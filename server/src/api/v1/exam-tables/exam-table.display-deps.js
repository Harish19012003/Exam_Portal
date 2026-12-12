/**
 * Keys that must stay in slim row payloads so client-side paint can work
 * (combined / summary / Unique import rollups / similar display-only columns).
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

/** Pull `{field_key}` refs out of a Unique-import whereFormula snapshot. */
const addFormulaRefKeys = (set, formula) => {
  const raw = String(formula || '');
  if (!raw) return;
  for (const m of raw.matchAll(/\{([a-zA-Z0-9_]+)\}/g)) addKey(set, m[1]);
};

/**
 * Official Unique-import data contract for slim row payloads (every exam tab).
 *
 * Unique import groups shared center rows on the client. Sum/Count/Where read
 * source keys that often live only on Center list — not as columns on the open
 * tab. Those keys must remain in `values` whenever `features.uniqueRowKeys` /
 * `features.uniqueRowAggregates` reference them (Write-to targets stay real
 * columns on the destination page and are already in the tab field list).
 *
 * @param {object|null|undefined} features Tab features (`uniqueRowKeys` / `uniqueRowAggregates`).
 * @returns {Set<string>}
 */
export const collectUniqueImportDependencyKeys = (features = null) => {
  const keys = new Set();
  if (!features || typeof features !== 'object') return keys;
  addKeys(keys, features.uniqueRowKeys);
  const aggregates = Array.isArray(features.uniqueRowAggregates) ? features.uniqueRowAggregates : [];
  aggregates.forEach((rule) => {
    if (!rule || typeof rule !== 'object') return;
    addKey(keys, rule.sourceKey);
    addKey(keys, rule.whereKey);
    addKey(keys, rule.targetKey);
    // Where on a formula field (e.g. final_mock) needs the formula’s inputs in slim values.
    addFormulaRefKeys(keys, rule.whereFormula);
    const whereKey = String(rule.whereKey || '').trim();
    if (whereKey === 'final_mock' || /final_?mock/i.test(whereKey)) {
      addKey(keys, 'mock_attendance');
      addKey(keys, 'mock_report');
      addKey(keys, 'final_mock');
    }
  });
  return keys;
};

const hasUniqueImportConfig = (features) => {
  if (!features || typeof features !== 'object') return false;
  if (Array.isArray(features.uniqueRowKeys) && features.uniqueRowKeys.some((k) => String(k || '').trim())) {
    return true;
  }
  if (
    Array.isArray(features.uniqueRowAggregates) &&
    features.uniqueRowAggregates.some((r) => r && typeof r === 'object')
  ) {
    return true;
  }
  return false;
};

/**
 * Prefer this tab’s saved Unique-import features; else the service preset for the
 * same view — mirrors client `resolveUniqueImportFeatures` so every page’s slim
 * payload matches the rollup the UI runs.
 */
export const resolveUniqueImportFeaturesForSlim = (examFeatures = null, presetFeatures = null) => {
  if (hasUniqueImportConfig(examFeatures)) return examFeatures;
  if (hasUniqueImportConfig(presetFeatures)) {
    return {
      ...(examFeatures && typeof examFeatures === 'object' ? examFeatures : {}),
      uniqueRowKeys: presetFeatures.uniqueRowKeys,
      uniqueRowAggregates: presetFeatures.uniqueRowAggregates,
    };
  }
  return examFeatures;
};

/** True when Unique import needs Center date×shift cell values (Max all day / ds_* sums). */
export const uniqueImportNeedsDateShiftValues = (features = null) => {
  const deps = collectUniqueImportDependencyKeys(features);
  if (!deps.size) return false;
  for (const key of deps) {
    if (/^ds_/i.test(key) || /allday/i.test(key)) return true;
  }
  // Any Unique-import tab may sum Max all day later — shared center rows carry ds_*.
  return hasUniqueImportConfig(features);
};
