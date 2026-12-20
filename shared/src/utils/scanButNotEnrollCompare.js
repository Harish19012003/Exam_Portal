/**
 * Scan but not Enroll: compare TrustView biometric_enrollments rolls
 * between two shift ids (S1 / S2) and group missing rolls by Center Code.
 *
 * Enroll in S1 not in S2 = present in Shift 1, absent from Shift 2.
 * Enroll in S2 not in S1 = present in Shift 2, absent from Shift 1.
 * Roll comparison uses the exact CSV value; display strips leading zeros.
 */

const JUNK = /[\uFEFF\u200B\u200C\u200D\u00A0]/g;
const MAX_CELL_CHARS = 45000;

export const SCAN_BUT_NOT_ENROLL_VIEW = 'scan-but-not-enroll';
export const SCAN_COMPARE_TYPE = 'biometric_enrollments';

export const SCAN_BUT_NOT_ENROLL_FIELDS = [
  { id: 'sbne_date', key: 'date', label: 'Date', dataType: 'date', order: 1 },
  { id: 'sbne_center_code', key: 'center_code', label: 'Center Code', dataType: 'text', order: 2 },
  {
    id: 'sbne_enroll_s1_not_s2',
    key: 'enroll_in_s1_not_s2',
    label: 'Enroll in S1 not in S2',
    dataType: 'text',
    order: 3,
  },
  {
    id: 'sbne_enroll_s2_not_s1',
    key: 'enroll_in_s2_not_s1',
    label: 'Enroll in S2 not in S1',
    dataType: 'text',
    order: 4,
  },
];

/** One Date cell. Same day stays one value; different S1 / S2 days stay both. */
export const scanCompareDateLabel = (date1, date2) => {
  const first = cleanScanText(date1);
  const second = cleanScanText(date2);
  if (first && second && first !== second) return `${first} / ${second}`;
  return first || second || '';
};

export const cleanScanText = (value) =>
  String(value == null ? '' : value).replace(JUNK, '').trim();

const normHeader = (value) => cleanScanText(value).toLowerCase().replace(/[^a-z0-9]/g, '');

const findCol = (header, exact, loose) => {
  const names = header.map(normHeader);
  for (const name of exact) {
    const idx = names.indexOf(name);
    if (idx >= 0) return idx;
  }
  for (let i = 0; i < names.length; i += 1) {
    if (loose(names[i])) return i;
  }
  return -1;
};

const showRoll = (roll) => {
  const text = String(roll || '');
  return text.replace(/^0+/, '') || '0';
};

const rollSortKey = (roll) => {
  if (/^\d+$/.test(roll)) return [0, Number(roll), ''];
  return [1, 0, String(roll).toLowerCase()];
};

const compareRollKeys = (a, b) => {
  const ka = rollSortKey(a);
  const kb = rollSortKey(b);
  if (ka[0] !== kb[0]) return ka[0] - kb[0];
  if (ka[1] !== kb[1]) return ka[1] - kb[1];
  return ka[2].localeCompare(kb[2]);
};

/** Header row from the first record’s keys. */
export const enrollmentHeaderFromRecords = (records) => {
  const first = Array.isArray(records) ? records.find((row) => row && typeof row === 'object') : null;
  return first ? Object.keys(first) : [];
};

export const resolveEnrollmentColumns = (header, label = 'Shift') => {
  const names = Array.isArray(header) ? header : [];
  const rollCol = findCol(names, ['rollnumber', 'rollno', 'rollnum', 'roll'], (n) => n.includes('roll'));
  const centreCol = findCol(
    names,
    ['centercode', 'centrecode', 'centercd', 'centrecd'],
    (n) => (n.includes('center') || n.includes('centre')) && n.includes('code'),
  );
  if (rollCol < 0 || centreCol < 0) {
    const shown = names.map(cleanScanText).filter(Boolean).join(', ') || '(none)';
    throw new Error(
      `${label}: the download did not include Roll Number and Center Code. Columns: ${shown}.`,
    );
  }
  return { rollKey: names[rollCol], centreKey: names[centreCol] };
};

const finishIndex = (rollToCentre, stats, extra = {}) => {
  stats.unique = rollToCentre.size;
  stats.noCentre = [...rollToCentre.values()].filter((centre) => !centre).length;
  return { rollToCentre, stats, ...extra };
};

const rememberRoll = (rollToCentre, roll, centre) => {
  if (!rollToCentre.has(roll) || (centre && !rollToCentre.get(roll))) {
    rollToCentre.set(roll, centre);
  }
};

/**
 * Unique roll → centre from one shift’s enrollment rows.
 * First row wins, unless that row had no centre and a later row does.
 */
export const indexEnrollmentRolls = (records, label = 'Shift') => {
  const list = Array.isArray(records) ? records : [];
  const header = enrollmentHeaderFromRecords(list);
  if (!header.length) {
    throw new Error(`${label}: empty enrollment download.`);
  }
  const { rollKey, centreKey } = resolveEnrollmentColumns(header, label);
  const rollToCentre = new Map();
  const stats = { rows: 0, blankRoll: 0, shortRows: 0, unique: 0, noCentre: 0 };

  for (const row of list) {
    stats.rows += 1;
    if (!row || typeof row !== 'object') {
      stats.shortRows += 1;
      continue;
    }
    const hasRoll = Object.prototype.hasOwnProperty.call(row, rollKey);
    const hasCentre = Object.prototype.hasOwnProperty.call(row, centreKey);
    if (!hasRoll || !hasCentre) stats.shortRows += 1;
    const roll = cleanScanText(row[rollKey]);
    if (!roll) {
      stats.blankRoll += 1;
      continue;
    }
    rememberRoll(rollToCentre, roll, cleanScanText(row[centreKey]));
  }

  return finishIndex(rollToCentre, stats, { rollKey, centreKey });
};

/** Incremental indexer for a streamed CSV (header first, then one data row at a time). */
export const createEnrollmentIndexer = (label = 'Shift') => {
  let header = null;
  let rollCol = -1;
  let centreCol = -1;
  let need = 0;
  const rollToCentre = new Map();
  const stats = { rows: 0, blankRoll: 0, shortRows: 0, unique: 0, noCentre: 0 };

  return {
    pushCells(cells) {
      const row = Array.isArray(cells) ? cells : [];
      if (!header) {
        header = row.map((cell) => cleanScanText(cell));
        const cols = resolveEnrollmentColumns(header, label);
        rollCol = header.indexOf(cols.rollKey);
        centreCol = header.indexOf(cols.centreKey);
        need = Math.max(rollCol, centreCol) + 1;
        return;
      }
      stats.rows += 1;
      if (row.length < need) stats.shortRows += 1;
      const roll = cleanScanText(row[rollCol]);
      if (!roll) {
        stats.blankRoll += 1;
        return;
      }
      rememberRoll(rollToCentre, roll, cleanScanText(row[centreCol]));
    },
    finish() {
      if (!header) throw new Error(`${label}: empty enrollment download.`);
      return finishIndex(rollToCentre, stats);
    },
  };
};

/** Rolls in source that are not in target: [{ centre, roll }]. */
export const missingRolls = (source, target) => {
  const out = [];
  const src = source instanceof Map ? source : new Map();
  const tgt = target instanceof Map ? target : new Map();
  for (const [roll, centre] of src.entries()) {
    if (!tgt.has(roll)) out.push({ centre: centre || 'NO CENTRE', roll });
  }
  return out;
};

const chunkRolls = (rolls) => {
  const chunks = [];
  let cur = [];
  let size = 0;
  for (const roll of rolls) {
    if (cur.length && size + roll.length + 1 > MAX_CELL_CHARS) {
      chunks.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(roll);
    size += roll.length + 1;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
};

const rollsByCentre = (pairs) => {
  const grouped = new Map();
  for (const pair of Array.isArray(pairs) ? pairs : []) {
    const centre = cleanScanText(pair?.centre) || 'NO CENTRE';
    const roll = showRoll(pair?.roll);
    if (!grouped.has(centre)) grouped.set(centre, []);
    grouped.get(centre).push(roll);
  }
  for (const [centre, rolls] of grouped.entries()) {
    grouped.set(centre, rolls.slice().sort(compareRollKeys));
  }
  return grouped;
};

const splitRollText = (value) =>
  String(value || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

/**
 * One row per Center Code.
 * Enroll in S1 not in S2 / Enroll in S2 not in S1 are comma-separated rolls.
 * A side longer than the Sheets-style cell limit continues on the next row.
 */
export const buildScanCompareRows = (s1NotS2, s2NotS1, date = '', sortBase = 1) => {
  const left = rollsByCentre(s1NotS2);
  const right = rollsByCentre(s2NotS1);
  const centres = [...new Set([...left.keys(), ...right.keys()])].sort((a, b) => a.localeCompare(b));
  const rows = [];
  let order = sortBase;
  for (const centre of centres) {
    const leftChunks = chunkRolls(left.get(centre) || []);
    const rightChunks = chunkRolls(right.get(centre) || []);
    const count = Math.max(leftChunks.length, rightChunks.length);
    for (let index = 0; index < count; index += 1) {
      rows.push({
        date: cleanScanText(date),
        center_code: centre,
        enroll_in_s1_not_s2: (leftChunks[index] || []).join(','),
        enroll_in_s2_not_s1: (rightChunks[index] || []).join(','),
        sort_order: order,
      });
      order += 1;
    }
  }
  return rows;
};

const isLegacyScanRow = (row) =>
  Boolean(row) &&
  row.enroll_in_s1_not_s2 == null &&
  row.enroll_in_s2_not_s1 == null &&
  (row.missing_in != null || row.roll_no != null);

/**
 * Show stored comparison rows as the four report columns.
 * Older fetches stored one side per row plus Summary lines; those are pivoted here.
 */
export const presentScanCompareRows = (rows) => {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.some(isLegacyScanRow)) {
    return {
      rows: list.map((row, index) => ({
        ...row,
        date: cleanScanText(row?.date),
        center_code: cleanScanText(row?.center_code),
        enroll_in_s1_not_s2: String(row?.enroll_in_s1_not_s2 || ''),
        enroll_in_s2_not_s1: String(row?.enroll_in_s2_not_s1 || ''),
        sort_order: Number(row?.sort_order) || index + 1,
      })),
      shift1: '',
      shift2: '',
      date: cleanScanText(list.find((row) => cleanScanText(row?.date))?.date),
    };
  }

  const byCentre = new Map();
  let shift1 = '';
  let shift2 = '';
  for (const row of list) {
    if (!row || typeof row !== 'object') continue;
    if (cleanScanText(row.missing_in) === 'Summary') {
      const metric = cleanScanText(row.center_code);
      if (metric === 'Shift 1 id') shift1 = cleanScanText(row.roll_no);
      if (metric === 'Shift 2 id') shift2 = cleanScanText(row.roll_no);
      continue;
    }
    const centre = cleanScanText(row.center_code);
    if (!centre || centre === 'No data') continue;
    if (!byCentre.has(centre)) byCentre.set(centre, { left: [], right: [] });
    const bucket = byCentre.get(centre);
    const rolls = splitRollText(row.roll_no);
    if (cleanScanText(row.missing_in) === 'Shift 2') bucket.left.push(...rolls);
    else if (cleanScanText(row.missing_in) === 'Shift 1') bucket.right.push(...rolls);
  }

  const centres = [...byCentre.keys()].sort((a, b) => a.localeCompare(b));
  const out = centres.map((centre, index) => {
    const bucket = byCentre.get(centre);
    return {
      date: '',
      center_code: centre,
      enroll_in_s1_not_s2: bucket.left.join(','),
      enroll_in_s2_not_s1: bucket.right.join(','),
      sort_order: index + 1,
    };
  });
  return { rows: out, shift1, shift2, date: '' };
};

/**
 * Full comparison payload for one S1 / S2 pair.
 * @returns {{ rows: object[], summary: object, missingInShift2: number, missingInShift1: number }}
 */
export const compareScanButNotEnroll = ({
  shift1Records,
  shift2Records,
  shift1Id = '',
  shift2Id = '',
  runTime = '',
  date = '',
} = {}) => {
  const s1 = indexEnrollmentRolls(shift1Records, 'Shift 1');
  const s2 = indexEnrollmentRolls(shift2Records, 'Shift 2');
  return compareIndexedShifts({ s1, s2, shift1Id, shift2Id, runTime, date });
};

/** Compare two already-indexed shifts. */
export const compareIndexedShifts = ({
  s1,
  s2,
  shift1Id = '',
  shift2Id = '',
  runTime = '',
  date = '',
} = {}) => {
  const missShift2 = missingRolls(s1.rollToCentre, s2.rollToCentre);
  const missShift1 = missingRolls(s2.rollToCentre, s1.rollToCentre);
  const summary = {
    runTime,
    shift1: String(shift1Id || ''),
    shift2: String(shift2Id || ''),
    shift1Rows: s1.stats.rows,
    shift2Rows: s2.stats.rows,
    shift1Unique: s1.stats.unique,
    shift2Unique: s2.stats.unique,
    shift1Blank: s1.stats.blankRoll,
    shift2Blank: s2.stats.blankRoll,
    shift1Short: s1.stats.shortRows,
    shift2Short: s2.stats.shortRows,
    shift1NoCentre: s1.stats.noCentre,
    shift2NoCentre: s2.stats.noCentre,
    missingInShift2: missShift2.length,
    missingInShift1: missShift1.length,
  };
  const rows = buildScanCompareRows(missShift2, missShift1, date);
  return {
    rows,
    summary,
    missingInShift2: missShift2.length,
    missingInShift1: missShift1.length,
  };
};
