/**
 * Sync Pending summary: Date + Shift + Centre Code with Sync Pending count.
 * Raw TrustView rows (type=pending_sync_status) stay in device_sync_pending; this runs on read.
 *
 * Count = number of pending rows in the group (typical line-item CSV).
 * If a numeric Sync Pending / Count column is present, those values are summed instead.
 */

const trim = (value) => String(value ?? '').trim();

const bag = (row) => {
  if (!row || typeof row !== 'object') return {};
  if (row.values && typeof row.values === 'object') return { ...row, ...row.values };
  return row;
};

const compareCenterCodes = (a, b) => {
  const na = Number(a);
  const nb = Number(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb) && a !== '' && b !== '') return na - nb;
  return String(a).localeCompare(String(b), undefined, { numeric: true });
};

const groupSort = (a, b) =>
  a.date.localeCompare(b.date, undefined, { numeric: true }) ||
  a.shift.localeCompare(b.shift, undefined, { numeric: true }) ||
  compareCenterCodes(a.centre_code, b.centre_code);

const pendingNumber = (row) => {
  const r = bag(row);
  const raw =
    r.sync_pending_count ??
    r.sync_pending ??
    r.pending_count ??
    r.pending ??
    r.count ??
    r['Sync Pending'] ??
    r['Pending Count'] ??
    r.Count;
  if (raw === undefined || raw === null || trim(raw) === '') return null;
  const n = Number(String(raw).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};

/** Columns shown on the Sync Pending summary table. */
export const SYNC_PENDING_SUMMARY_FIELDS = [
  { id: 'sp_date', key: 'date', label: 'Date', dataType: 'date', order: 1 },
  { id: 'sp_shift', key: 'shift', label: 'Shift indicate', dataType: 'text', order: 2 },
  { id: 'sp_centre_code', key: 'centre_code', label: 'Centre Code', dataType: 'text', order: 3 },
  {
    id: 'sp_sync_pending_count',
    key: 'sync_pending_count',
    label: 'Sync Pending Count',
    dataType: 'number',
    order: 4,
  },
];

/**
 * @param {object[]} rows Flat sync-pending rows (Param date/shift stamped).
 * @returns {object[]} One row per Date + Shift + Centre Code.
 */
export const aggregateSyncPendingRows = (rows = []) => {
  /**
   * @type {Map<string, {
   *   date: string,
   *   shift: string,
   *   centre_code: string,
   *   rowCount: number,
   *   valueSum: number,
   *   hasValues: boolean,
   * }>}
   */
  const groups = new Map();

  for (const raw of Array.isArray(rows) ? rows : []) {
    const r = bag(raw);
    const date = trim(r.date);
    const shift = trim(r.shift);
    const centre_code = trim(
      r.centre_code ?? r.center_code ?? r.center ?? r['Centre Code'] ?? r.Centre,
    );
    const key = `${date}\0${shift}\0${centre_code}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        date,
        shift,
        centre_code,
        rowCount: 0,
        valueSum: 0,
        hasValues: false,
      };
      groups.set(key, group);
    }

    group.rowCount += 1;
    const n = pendingNumber(r);
    if (n != null) {
      group.hasValues = true;
      group.valueSum += n;
    }
  }

  return [...groups.values()]
    .sort(groupSort)
    .map((group, index) => {
      const id = `sync_pending_${index}_${group.date}_${group.shift}_${group.centre_code}`
        .replace(/\s+/g, '_')
        .replace(/[^\w.-]+/g, '_');
      return {
        id,
        date: group.date,
        shift: group.shift,
        centre_code: group.centre_code,
        sync_pending_count: group.hasValues ? group.valueSum : group.rowCount,
      };
    });
};
