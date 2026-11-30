/**
 * Aadhaar Failed Reason matrix from transaction rows
 * (Roll No, Response, Reason, Modality):
 *
 *   1. Top row — unique SUCCESS Roll Nos by modality (blank Reasons, like the sheet)
 *   2. Failed reason rows — unique Roll Nos per reason × modality
 *
 * KYC modalities merge into FINGERPRINT / FACE / IRIS.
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

const modalityCountsFromRollMap = (rollMap) => {
  let fingerprint = 0;
  let face = 0;
  let iris = 0;
  for (const modalities of rollMap.values()) {
    if (modalities.has('FINGERPRINT')) fingerprint += 1;
    if (modalities.has('FACE')) face += 1;
    if (modalities.has('IRIS')) iris += 1;
  }
  return { total: rollMap.size, fingerprint, face, iris };
};

const addModality = (rollMap, rollNo, modality) => {
  let mods = rollMap.get(rollNo);
  if (!mods) {
    mods = new Set();
    rollMap.set(rollNo, mods);
  }
  if (modality) mods.add(modality);
};

/**
 * @param {object[]} rows Flat transaction rows (or DynamicTable rows with `.values`).
 * @returns {object[]} Success row + reason rows (no Total).
 */
export const aggregateAadhaarFailedReasonRows = (rows = []) => {
  /** @type {Map<string, Set<string>>} success roll → modalities */
  const successByRoll = new Map();
  /** @type {Map<string, Map<string, Set<string>>>} reason → roll → modalities */
  const failedByReason = new Map();

  for (const raw of Array.isArray(rows) ? rows : []) {
    const r = bag(raw);
    const rollNo = cleanText(r.roll_no ?? r.rollNo ?? r['Roll No']);
    if (!rollNo) continue;

    const response = r.response ?? r.Response ?? r.status;
    const modality = normalizeModality(r.modality ?? r.Modality);

    if (isSuccess(response)) {
      addModality(successByRoll, rollNo, modality);
      continue;
    }

    const reason = cleanText(r.reason ?? r.Reason);
    let byRoll = failedByReason.get(reason);
    if (!byRoll) {
      byRoll = new Map();
      failedByReason.set(reason, byRoll);
    }
    addModality(byRoll, rollNo, modality);
  }

  const out = [];

  if (successByRoll.size) {
    const success = modalityCountsFromRollMap(successByRoll);
    out.push({
      id: 'aadhaar_failed_success',
      // Blank Reasons cell — matches the sheet’s top Success summary row.
      reason: '',
      count: success.total,
      fingerprint: success.fingerprint,
      face: success.face,
      iris: success.iris,
    });
  }

  const sortedReasons = [...failedByReason.keys()].sort((a, b) => {
    if (!a && b) return 1;
    if (a && !b) return -1;
    return String(a).localeCompare(String(b));
  });

  sortedReasons.forEach((reason, index) => {
    const counts = modalityCountsFromRollMap(failedByReason.get(reason));
    const id = `aadhaar_failed_${index}_${reason || 'blank'}`.replace(/[^\w.-]+/g, '_');
    out.push({
      id,
      reason: reason || '',
      count: counts.total,
      fingerprint: counts.fingerprint,
      face: counts.face,
      iris: counts.iris,
    });
  });

  return out;
};
