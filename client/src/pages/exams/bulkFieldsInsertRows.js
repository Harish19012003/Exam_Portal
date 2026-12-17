/** Keep first row per key; blank rows stay. Prevents Unique-import / ensure races. */
export function dedupeRowsByKey(list = []) {
  const seen = new Set();
  const out = [];
  for (const r of list) {
    const k = String(r?.key || '').trim();
    if (!k) {
      out.push(r);
      continue;
    }
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
}

/** Merge new field rows into the bulk grid (before blank rows). */
export function insertBulkRowsIntoGrid({ additions, prev, maxRows }) {
  if (!additions.length) return prev;
  const have = new Set(prev.map((r) => String(r.key || '').trim()).filter(Boolean));
  const fresh = [];
  for (const row of additions) {
    const k = String(row?.key || '').trim();
    if (!k || have.has(k)) continue;
    have.add(k);
    fresh.push(row);
  }
  if (!fresh.length) return dedupeRowsByKey(prev);
  const blankStart = prev.findIndex(
    (r) => !r.existingId && !String(r.label || '').trim() && !String(r.key || '').trim(),
  );
  const merged =
    blankStart < 0 ? [...prev, ...fresh] : [...prev.slice(0, blankStart), ...fresh, ...prev.slice(blankStart)];
  return dedupeRowsByKey(merged).slice(0, maxRows);
}