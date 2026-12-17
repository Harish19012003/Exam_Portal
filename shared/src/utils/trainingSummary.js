/**
 * Training storage: summarize raw TrustView enrollment/transaction rows into
 * one compact row per Centre Code (across all fetched TS shifts).
 *
 * Columns (sheet-aligned):
 *   Centre Code | Unique Device Count | Unique BioDevice Count
 *   | Unique Device ID | Unique BioDevice ID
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

const joinSorted = (set) =>
  [...set].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).join(', ');

/** Collect all Device-like values from a TrustView row (transactions + biometric headers). */
const pickDeviceIds = (r) =>
  [
    r.device_id,
    r['Device ID'],
    r.DeviceID,
    r.Device,
    r.device,
    r['Unique Device ID'],
  ]
    .map(trim)
    .filter(Boolean);

const pickBioDeviceIds = (r) =>
  [
    r.bio_device_id,
    r['Bio Device ID'],
    r.BioDevice,
    r.biodevice,
    r.bio_device,
    r['Unique BioDevice ID'],
    r['Unique Bio Device ID'],
  ]
    .map(trim)
    .filter(Boolean);

const pickCentre = (r) =>
  trim(r.centre_code ?? r.center_code ?? r.center ?? r['Centre Code'] ?? r.Centre);

/** Columns shown on the Training summary table (no Date / Shift). */
export const TRAINING_SUMMARY_FIELDS = [
  { id: 'tr_centre_code', key: 'centre_code', label: 'Centre Code', dataType: 'text', order: 1 },
  {
    id: 'tr_unique_device_count',
    key: 'unique_device_count',
    label: 'Unique Device Count',
    dataType: 'number',
    order: 2,
  },
  {
    id: 'tr_unique_bio_count',
    key: 'unique_bio_device_count',
    label: 'Unique BioDevice Count',
    dataType: 'number',
    order: 3,
  },
  {
    id: 'tr_unique_device_id',
    key: 'device_id',
    label: 'Unique Device ID',
    dataType: 'text',
    order: 4,
  },
  {
    id: 'tr_unique_bio_id',
    key: 'bio_device_id',
    label: 'Unique BioDevice ID',
    dataType: 'text',
    order: 5,
  },
];

/**
 * @param {object[]} rawRows TrustView rows (mapped or raw CSV objects).
 * @returns {object[]} One summary row per Centre Code.
 */
export const summarizeTrainingRows = (rawRows = []) => {
  /** @type {Map<string, { centre_code: string, devices: Set<string>, bioDevices: Set<string> }>} */
  const byCentre = new Map();

  for (const raw of Array.isArray(rawRows) ? rawRows : []) {
    const r = bag(raw);
    const centre_code = pickCentre(r);
    if (!centre_code) continue;

    let bucket = byCentre.get(centre_code);
    if (!bucket) {
      bucket = { centre_code, devices: new Set(), bioDevices: new Set() };
      byCentre.set(centre_code, bucket);
    }

    for (const deviceId of pickDeviceIds(r)) bucket.devices.add(deviceId);
    for (const bioId of pickBioDeviceIds(r)) bucket.bioDevices.add(bioId);
  }

  return [...byCentre.values()]
    .sort((a, b) => compareCenterCodes(a.centre_code, b.centre_code))
    .map((bucket, index) => {
      const id = `training_${index}_${bucket.centre_code}`.replace(/[^\w.-]+/g, '_');
      return {
        id,
        centre_code: bucket.centre_code,
        unique_device_count: bucket.devices.size,
        unique_bio_device_count: bucket.bioDevices.size,
        device_id: joinSorted(bucket.devices),
        bio_device_id: joinSorted(bucket.bioDevices),
      };
    });
};
