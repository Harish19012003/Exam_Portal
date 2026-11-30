/**
 * Aadhaar Failed Reason matrix from transaction rows
 * (Roll No, Response, Reason, Modality):
 *
 *   - Ignore SUCCESS rows
 *   - For FAILED (non-success) rows, collect modalities per (roll, reason)
 *   - Count each roll once per reason (unique Roll No), even if they later succeeded
 *
 * Earlier “never succeeded” filtering hid all rows when every failure was
 * followed by a SUCCESS in the same shift — operators still need the reason matrix.
 *
 * KYC modalities merge into FINGERPRINT / FACE / IRIS.
 * Output: Reasons | Count | FINGERPRINT | FACE | IRIS
 */

const trim = (value) => String(value ?? '').trim();

const bag = (row) => {
  if (!row || typeof row !== 'object') return {};
  if (row.values && typeof row.values === 'object') return { ...row, ...row.values };
  return row;
};

const isSuccess = (response) => /^success$/i.test(trim(response));

/** Strip accidental wrapping quotes from TrustView / CSV cells. */
const cleanText = (value) => {
  let s = trim(value);
  if (
    (s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
    (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
  ) {
    s = s.slice(1, -1).trim();
  }
  return s;
};

const normalizeModality = (raw) => {
  let modality = cleanText(raw).toUpperCase();
  if (modality === 'FINGERPRINT_KYC') modality = 'FINGERPRINT';
  else if (modality === 'FACE_KYC') modality = 'FACE';
  else if (modality === 'IRIS_KYC') modality = 'IRIS';
  return modality;
};

/** Columns shown on the Aadhaar Failed Reason summary table. */
export const AADHAAR_FAILED_REASON_SUMMARY_FIELDS = [
  { id: 'afr_reason', key: 'reason', label: 'Reasons', dataType: 'text', order: 1 },
  { id: 'afr_count', key: 'count', label: 'Count', dataType: 'number', order: 2 },
  { id: 'afr_fingerprint', key: 'fingerprint', label: 'FINGERPRINT', dataType: 'number', order: 3 },
  { id: 'afr_face', key: 'face', label: 'FACE', dataType: 'number', order: 4 },
  { id: 'afr_iris', key: 'iris', label: 'IRIS', dataType: 'number', order: 5 },
];

/**
 * Unique failed Roll Nos per reason × modality for one date+shift slice.
 * @param {object[]} rows
 * @returns {Map<string, { total: number, fingerprint: number, face: number, iris: number }>}
 */
const reasonCountsForPartition = (rows) => {
  /** @type {Map<string, Map<string, Set<string>>>} */
  const failedRollNumbers = new Map();

  for (const raw of rows) {
    const r = bag(raw);
    const rollNo = cleanText(r.roll_no ?? r.rollNo ?? r['Roll No']);
    if (!rollNo) continue;

    const response = r.response ?? r.Response ?? r.status;
    if (isSuccess(response)) continue;

    const reason = cleanText(r.reason ?? r.Reason);
    const modality = normalizeModality(r.modality ?? r.Modality);

    let byReason = failedRollNumbers.get(rollNo);
    if (!byReason) {
      byReason = new Map();
      failedRollNumbers.set(rollNo, byReason);
    }
    let modalities = byReason.get(reason);
    if (!modalities) {
      modalities = new Set();
      byReason.set(reason, modalities);
    }
    if (modality) modalities.add(modality);
  }

  /** @type {Map<string, { total: number, fingerprint: number, face: number, iris: number }>} */
  const reasonCounts = new Map();

  for (const byReason of failedRollNumbers.values()) {
    for (const [reason, modalities] of byReason.entries()) {
      let counts = reasonCounts.get(reason);
      if (!counts) {
        counts = { total: 0, fingerprint: 0, face: 0, iris: 0 };
        reasonCounts.set(reason, counts);
      }
      counts.total += 1;
      if (modalities.has('FINGERPRINT')) counts.fingerprint += 1;
      if (modalities.has('FACE')) counts.face += 1;
      if (modalities.has('IRIS')) counts.iris += 1;
    }
  }

  return reasonCounts;
};

/**
 * @param {object[]} rows Flat transaction rows (or DynamicTable rows with `.values`).
 * @returns {object[]} Matrix rows (one per reason).
 */
export const aggregateAadhaarFailedReasonRows = (rows = []) => {
  /** @type {Map<string, object[]>} */
  const partitions = new Map();

  for (const raw of Array.isArray(rows) ? rows : []) {
    const r = bag(raw);
    const date = cleanText(r.date);
    const shift = cleanText(r.shift);
    const key = `${date}\0${shift}`;
    let list = partitions.get(key);
    if (!list) {
      list = [];
      partitions.set(key, list);
    }
    list.push(r);
  }

  /** @type {Map<string, { total: number, fingerprint: number, face: number, iris: number }>} */
  const merged = new Map();

  for (const partRows of partitions.values()) {
    const partCounts = reasonCountsForPartition(partRows);
    for (const [reason, counts] of partCounts.entries()) {
      let acc = merged.get(reason);
      if (!acc) {
        acc = { total: 0, fingerprint: 0, face: 0, iris: 0 };
        merged.set(reason, acc);
      }
      acc.total += counts.total;
      acc.fingerprint += counts.fingerprint;
      acc.face += counts.face;
      acc.iris += counts.iris;
    }
  }

  const sortedReasons = [...merged.keys()].sort((a, b) => {
    if (!a && b) return 1;
    if (a && !b) return -1;
    return String(a).localeCompare(String(b));
  });

  return sortedReasons.map((reason, index) => {
    const counts = merged.get(reason);
    const id = `aadhaar_failed_${index}_${reason || 'blank'}`.replace(/[^\w.-]+/g, '_');
    return {
      id,
      reason: reason || '',
      count: counts.total,
      fingerprint: counts.fingerprint,
      face: counts.face,
      iris: counts.iris,
    };
  });
};
