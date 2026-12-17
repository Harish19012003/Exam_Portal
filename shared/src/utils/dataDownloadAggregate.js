/**
 * Data Download summary (aligned with Harry_DD + visible Download Time dates):
 *
 * One row per Download-Time date + Param Shift + Center Code:
 *   - Date             = calendar date from each row's Download Time
 *                        (falls back to Param-stamped date only if Download Time missing)
 *   - Shift indicate   = Param shift stamp from the fetch
 *   - Center Code
 *   - Device Count     = unique Device IDs within that date + center
 *   - Avg Battery      = mean Battery for rows in that group
 *   - Avg Download Time = mean time-of-day of Download Time as HH:mm:ss
 *
 * Same device on another download date appears again on that date's row
 * (Harry_DD pass-1 uniqueness). Param date is NOT forced onto every row.
 */

const NO_DATA = 'No Data Found';
const AVG_DECIMALS = 2;

const trim = (value) => String(value ?? '').trim();

const bag = (row) => {
  if (!row || typeof row !== 'object') return {};
  if (row.values && typeof row.values === 'object') return { ...row, ...row.values };
  return row;
};

const pad2 = (n) => (n < 10 ? '0' : '') + n;

const parseNumber = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const match = String(value).match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const num = Number.parseFloat(match[0]);
  return Number.isFinite(num) ? num : null;
};

const roundAvg = (num) => {
  const factor = 10 ** AVG_DECIMALS;
  return Math.round(num * factor) / factor;
};

const secondsToHHMMSS = (totalSeconds) => {
  const h = Math.floor(totalSeconds / 3600) % 24;
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
};

/** @returns {{ dateKey: string, secondsOfDay: number|null } | null} */
export const parseDownloadDateTime = (value) => {
  if (value === null || value === undefined || value === '') return null;
  if (Object.prototype.toString.call(value) === '[object Date]' && !Number.isNaN(value.getTime())) {
    return dateToParts(value);
  }

  const str = trim(value);
  if (!str) return null;

  let y;
  let mo;
  let d;
  let h = 0;
  let mi = 0;
  let s = 0;

  let m = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    y = Number.parseInt(m[1], 10);
    mo = Number.parseInt(m[2], 10);
    d = Number.parseInt(m[3], 10);
    h = m[4] ? Number.parseInt(m[4], 10) : 0;
    mi = m[5] ? Number.parseInt(m[5], 10) : 0;
    s = m[6] ? Number.parseInt(m[6], 10) : 0;
  } else {
    m = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
    if (m) {
      d = Number.parseInt(m[1], 10);
      mo = Number.parseInt(m[2], 10);
      y = Number.parseInt(m[3], 10);
      h = m[4] ? Number.parseInt(m[4], 10) : 0;
      mi = m[5] ? Number.parseInt(m[5], 10) : 0;
      s = m[6] ? Number.parseInt(m[6], 10) : 0;
    }
  }

  if (y !== undefined) {
    const dt = new Date(y, mo - 1, d, h, mi, s);
    if (!Number.isNaN(dt.getTime())) return dateToParts(dt);
  }

  const fallback = new Date(str);
  if (!Number.isNaN(fallback.getTime())) return dateToParts(fallback);
  return null;
};

const dateToParts = (dt) => {
  const y = dt.getFullYear();
  const mo = dt.getMonth() + 1;
  const d = dt.getDate();
  return {
    dateKey: `${y}-${pad2(mo)}-${pad2(d)}`,
    secondsOfDay: dt.getHours() * 3600 + dt.getMinutes() * 60 + dt.getSeconds(),
  };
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

/** Columns shown on the Data Download summary table. */
export const DATA_DOWNLOAD_SUMMARY_FIELDS = [
  { id: 'dd_date', key: 'date', label: 'Date', dataType: 'date', order: 1 },
  { id: 'dd_shift', key: 'shift', label: 'Shift indicate', dataType: 'text', order: 2 },
  { id: 'dd_center_code', key: 'center_code', label: 'Center Code', dataType: 'text', order: 3 },
  { id: 'dd_device_count', key: 'device', label: 'Device Count', dataType: 'number', order: 4 },
  { id: 'dd_avg_battery', key: 'avg_battery', label: 'Avg Battery', dataType: 'text', order: 5 },
  {
    id: 'dd_avg_download_time',
    key: 'avg_download_time',
    label: 'Avg Download Time',
    dataType: 'text',
    order: 6,
  },
];

/**
 * @param {object[]} rows Flat Mongo/API rows (or DynamicTable rows with `.values`).
 * @returns {object[]} One row per Download date + Shift + Center Code.
 */
export const aggregateDataDownloadRows = (rows = []) => {
  /**
   * @type {Map<string, {
   *   date: string,
   *   shift: string,
   *   center_code: string,
   *   deviceIds: Set<string>,
   *   rowCount: number,
   *   batterySum: number,
   *   batteryN: number,
   *   timeSecSum: number,
   *   timeSecN: number,
   * }>}
   */
  const groups = new Map();

  for (const raw of Array.isArray(rows) ? rows : []) {
    const r = bag(raw);
    const center_code = trim(r.center_code ?? r.center);
    if (!center_code) continue;

    const paramShift = trim(r.shift);
    const downloadTime = r.download_time ?? r.downloadTime ?? r['Download Time'];
    let parsed = parseDownloadDateTime(downloadTime);
    let hasClock = false;

    if (parsed) {
      hasClock = parsed.secondsOfDay !== null && parsed.secondsOfDay !== undefined;
    } else {
      // No Download Time stored — last resort Param date (date-only, no avg time).
      const paramDate = trim(r.date);
      if (!paramDate) continue;
      const fromDate = parseDownloadDateTime(paramDate);
      parsed = { dateKey: fromDate?.dateKey || paramDate, secondsOfDay: null };
      hasClock = false;
    }

    const key = `${parsed.dateKey}\0${paramShift}\0${center_code}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        date: parsed.dateKey,
        shift: paramShift,
        center_code,
        deviceIds: new Set(),
        rowCount: 0,
        batterySum: 0,
        batteryN: 0,
        timeSecSum: 0,
        timeSecN: 0,
      };
      groups.set(key, g);
    }

    g.rowCount += 1;
    const deviceId = trim(r.device);
    if (deviceId) g.deviceIds.add(deviceId);

    if (hasClock) {
      g.timeSecSum += parsed.secondsOfDay;
      g.timeSecN += 1;
    }

    const batteryVal = parseNumber(r.battery ?? r.Battery);
    if (batteryVal !== null) {
      g.batterySum += batteryVal;
      g.batteryN += 1;
    }
  }

  return [...groups.values()]
    .sort(groupSort)
    .map((g, index) => {
      const avgBattery = g.batteryN > 0 ? roundAvg(g.batterySum / g.batteryN) : NO_DATA;
      const avgDownloadTime =
        g.timeSecN > 0 ? secondsToHHMMSS(Math.round(g.timeSecSum / g.timeSecN)) : NO_DATA;
      const id = `data_download_${index}_${g.date}_${g.shift}_${g.center_code}`.replace(
        /[^\w.-]+/g,
        '_',
      );
      return {
        id,
        date: g.date,
        shift: g.shift,
        center_code: g.center_code,
        device: g.deviceIds.size > 0 ? g.deviceIds.size : g.rowCount,
        avg_battery: avgBattery,
        avg_download_time: avgDownloadTime,
      };
    });
};
