import type { ColumnConfig, DataRow } from '../DynamicTable/types';
import { isFieldColumn } from '../DynamicTable/types';

/** Sentinel for “empty / missing cell” in set filters (not a real option label). */
export const FILTER_BLANK_VALUE = '__dt_blank__';
export const FILTER_BLANK_LABEL = '(Blank)';

export const isFilterBlankValue = (value: unknown) => String(value ?? '') === FILTER_BLANK_VALUE;

export const isCellBlank = (raw: unknown): boolean => {
  if (raw == null) return true;
  if (typeof raw === 'string' && !raw.trim()) return true;
  if (Array.isArray(raw) && raw.length === 0) return true;
  return false;
};

export const filterOptionLabel = (value: string) =>
  isFilterBlankValue(value) ? FILTER_BLANK_LABEL : value;

/** Per-field set-filter memory: counts by value + which rowIds already counted. */
export type SetFilterFieldMemory = {
  counts: Map<string, number>;
  seenRowIds: Set<string>;
};

export type SetFilterKnown = {
  values?: Iterable<string>;
  /** Counts keyed by option value (incl. FILTER_BLANK_VALUE). */
  counts?: Record<string, number>;
};

export function createSetFilterFieldMemory(): SetFilterFieldMemory {
  return { counts: new Map(), seenRowIds: new Set() };
}

const rowIdentity = (row: DataRow): string => {
  const id = row?.rowId ?? (row as { id?: string })?.id;
  return id != null && String(id) ? String(id) : '';
};

const bump = (map: Map<string, number>, key: string) => {
  map.set(key, (map.get(key) || 0) + 1);
};

/** Count value occurrences on a single page (no rowId dedupe). */
function countPageValues(rows: DataRow[], fieldKey: string): Record<string, number> {
  const map = new Map<string, number>();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const raw = row?.values?.[fieldKey];
    if (isCellBlank(raw)) {
      bump(map, FILTER_BLANK_VALUE);
      return;
    }
    if (Array.isArray(raw)) {
      const uniq = new Set<string>();
      raw.forEach((v) => {
        const s = String(v ?? '').trim();
        if (s) uniq.add(s);
      });
      uniq.forEach((s) => bump(map, s));
      return;
    }
    bump(map, String(raw));
  });
  const out: Record<string, number> = {};
  map.forEach((n, k) => {
    out[k] = n;
  });
  return out;
}

/** Add non-blank cell values for one field into `into`. */
export function collectDistinctFieldValues(
  rows: DataRow[],
  fieldKey: string,
  into: Set<string> = new Set(),
): Set<string> {
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const raw = row?.values?.[fieldKey];
    if (isCellBlank(raw)) return;
    if (Array.isArray(raw)) {
      raw.forEach((v) => {
        const s = String(v ?? '').trim();
        if (s) into.add(s);
      });
      return;
    }
    into.add(String(raw));
  });
  return into;
}

/** Blank + sorted distinct labels (optional extras e.g. current selection). */
export function optionsFromDistinctSet(
  values: Iterable<string>,
  extraSelected?: Iterable<string>,
): string[] {
  const set = new Set<string>();
  for (const v of values) {
    const s = String(v ?? '').trim();
    if (s && !isFilterBlankValue(s)) set.add(s);
  }
  if (extraSelected) {
    for (const v of extraSelected) {
      const s = String(v ?? '').trim();
      if (s && !isFilterBlankValue(s)) set.add(s);
    }
  }
  const sorted = Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
  return [FILTER_BLANK_VALUE, ...sorted];
}

export function countsRecordFromMemory(mem: SetFilterFieldMemory | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  if (!mem) return out;
  mem.counts.forEach((n, key) => {
    out[key] = n;
  });
  return out;
}

/**
 * Distinct values actually present in the loaded table rows, plus (Blank).
 * Prefer `columnForSetFilter` with stable memory so Apply does not shrink the list.
 */
export function distinctSetFilterOptions(rows: DataRow[], fieldKey: string): string[] {
  return optionsFromDistinctSet(collectDistinctFieldValues(rows, fieldKey));
}

/**
 * Count each unique row once per field. Does not shrink when later pages are filtered.
 * Returns true if any new row contributed.
 */
export function absorbSetFilterValues(
  memory: Map<string, SetFilterFieldMemory>,
  rows: DataRow[],
  fieldKeys: Iterable<string>,
): boolean {
  let changed = false;
  for (const key of fieldKeys) {
    let entry = memory.get(key);
    if (!entry) {
      entry = createSetFilterFieldMemory();
      memory.set(key, entry);
    }
    for (const row of Array.isArray(rows) ? rows : []) {
      const rid = rowIdentity(row);
      if (!rid || entry.seenRowIds.has(rid)) continue;
      entry.seenRowIds.add(rid);
      changed = true;

      const raw = row?.values?.[key];
      if (isCellBlank(raw)) {
        bump(entry.counts, FILTER_BLANK_VALUE);
        continue;
      }
      if (Array.isArray(raw)) {
        const uniq = new Set<string>();
        raw.forEach((v) => {
          const s = String(v ?? '').trim();
          if (s) uniq.add(s);
        });
        uniq.forEach((s) => bump(entry!.counts, s));
        continue;
      }
      bump(entry.counts, String(raw));
    }
  }
  return changed;
}

const SET_FILTER_TYPES = new Set(['status', 'dropdown', 'multiselect', 'select', 'tags']);

/** True when filter UI should be multi-checkbox (native set types or filterAsList). */
export function columnUsesSetFilter(col: ColumnConfig): boolean {
  if (!isFieldColumn(col)) return false;
  if (col.filterAsList) return true;
  return SET_FILTER_TYPES.has(col.dataType);
}

function parseKnown(known?: Iterable<string> | SetFilterKnown): SetFilterKnown {
  if (known == null) return {};
  if (Array.isArray(known) || known instanceof Set) return { values: known };
  if (typeof known === 'object' && ('values' in known || 'counts' in known)) {
    return known as SetFilterKnown;
  }
  if (typeof (known as Iterable<string>)[Symbol.iterator] === 'function') {
    return { values: known as Iterable<string> };
  }
  return {};
}

/**
 * Remap a set-filter column so its filter UI lists used values (+ Blank) with counts.
 * `known` = stable memory for this field (survives Apply / page filter).
 */
export function columnForSetFilter(
  col: ColumnConfig,
  rows: DataRow[],
  known?: Iterable<string> | SetFilterKnown,
): ColumnConfig {
  if (!isFieldColumn(col)) return col;
  if (!columnUsesSetFilter(col)) return col;

  const { values: knownValues, counts: knownCounts } = parseKnown(known);
  const set = new Set<string>();
  if (knownValues) {
    for (const v of knownValues) {
      if (!isFilterBlankValue(v) && String(v ?? '').trim()) set.add(String(v).trim());
    }
  }
  if (knownCounts) {
    Object.keys(knownCounts).forEach((k) => {
      if (!isFilterBlankValue(k) && k) set.add(k);
    });
  }
  collectDistinctFieldValues(rows, col.key, set);

  const counts: Record<string, number> =
    knownCounts && Object.keys(knownCounts).length > 0
      ? { ...knownCounts }
      : countPageValues(rows, col.key);

  return {
    ...col,
    options: optionsFromDistinctSet(set),
    optionCounts: counts,
  };
}
