/**
 * CSR summary: Date + Shift + Center Code with Count and Verified only.
 * Raw rows stay in device_csr; this runs on read.
 *
 * Count = sum of numeric Count values in the group (falls back to row count).
 * Verified = Yes if any row is Yes; otherwise No when present; blank if none.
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
  compareCenterCodes(a.center_code, b.center_code);

const countNumber = (value) => {
  const n = Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
};

const isVerifiedYes = (value) => {
  const v = trim(value).toLowerCase();
  return v === 'yes' || v === 'y' || v === 'true' || v === '1' || v === 'verified';
};

const isVerifiedNo = (value) => {
  const v = trim(value).toLowerCase();
  return v === 'no' || v === 'n' || v === 'false' || v === '0';
};

/** Columns shown on the CSR summary table. */
export const CSR_SUMMARY_FIELDS = [
  { id: 'csr_date', key: 'date', label: 'Date', dataType: 'date', order: 1 },
  { id: 'csr_shift', key: 'shift', label: 'Shift indicate', dataType: 'text', order: 2 },
  { id: 'csr_center_code', key: 'center_code', label: 'Center Code', dataType: 'text', order: 3 },
  { id: 'csr_count', key: 'count', label: 'Count', dataType: 'number', order: 4 },
  { id: 'csr_verified', key: 'verified', label: 'Verified', dataType: 'text', order: 5 },
];

/**
 * @param {object[]} rows Flat CSR rows (Param date/shift stamped).
 * @returns {object[]} One row per Date + Shift + Center Code.
 */
export const aggregateCsrRows = (rows = []) => {
  /**
   * @type {Map<string, {
   *   date: string,
   *   shift: string,
   *   center_code: string,
   *   rowCount: number,
   *   countSum: number,
   *   hasCount: boolean,
   *   anyYes: boolean,
   *   anyNo: boolean,
   * }>}
   */
  const groups = new Map();

  for (const raw of Array.isArray(rows) ? rows : []) {
    const r = bag(raw);
    const date = trim(r.date);
    const shift = trim(r.shift);
    const center_code = trim(
      r.center_code ?? r.centre_code ?? r.center ?? r['Center code'] ?? r['Centre Code'],
    );
    const key = `${date}\0${shift}\0${center_code}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        date,
        shift,
        center_code,
        rowCount: 0,
        countSum: 0,
        hasCount: false,
        anyYes: false,
        anyNo: false,
      };
      groups.set(key, group);
    }

    group.rowCount += 1;
    const n = countNumber(r.count ?? r.Count ?? r.csr_count);
    if (n != null) {
      group.hasCount = true;
      group.countSum += n;
    }

    const verified = r.verified ?? r.Verified;
    if (isVerifiedYes(verified)) group.anyYes = true;
    else if (isVerifiedNo(verified)) group.anyNo = true;
  }

  return [...groups.values()]
    .sort(groupSort)
    .map((group, index) => {
      const id = `csr_${index}_${group.date}_${group.shift}_${group.center_code}`
        .replace(/\s+/g, '_')
        .replace(/[^\w.-]+/g, '_');
      let verified = '';
      if (group.anyYes) verified = 'Yes';
      else if (group.anyNo) verified = 'No';
      return {
        id,
        date: group.date,
        shift: group.shift,
        center_code: group.center_code,
        count: group.hasCount ? group.countSum : group.rowCount,
        verified,
      };
    });
};
