/**
 * Training storage: summarize raw TrustView enrollment/transaction rows into
 * one compact row per Centre Code (plus Param Date / Shift indicate).
 *
 * Saves most of the raw volume — only unique device / bio-device counts are kept.
 */

const trim = (value) => String(value ?? '').trim();

const bag = (row) => {
  if (!row || typeof row !== 'object') return {};
  if (row.values && typeof row.values === 'object') return { ...row, ...row.values };
  return row;
};

/**
 * @param {object[]} rawRows Mapped TrustView rows (centre_code, device_id, bio_device_id, …).
 * @param {{ date?: string, shift?: string }} [meta] Param stamp for this fetch.
 * @returns {object[]} Summary rows for device_training.
 */
export const summarizeTrainingRows = (rawRows = [], meta = {}) => {
  const date = trim(meta.date);
  const shift = trim(meta.shift);

  /** @type {Map<string, { devices: Set<string>, bioDevices: Set<string> }>} */
  const byCentre = new Map();

  for (const raw of Array.isArray(rawRows) ? rawRows : []) {
    const r = bag(raw);
    const centre = trim(r.centre_code ?? r.center_code ?? r.center ?? r.Centre);
    if (!centre) continue;

    let bucket = byCentre.get(centre);
    if (!bucket) {
      bucket = { devices: new Set(), bioDevices: new Set() };
      byCentre.set(centre, bucket);
    }

    const deviceId = trim(r.device_id ?? r.device ?? r.Device);
    const bioId = trim(r.bio_device_id ?? r.biodevice ?? r.bio_device ?? r['Bio Device ID']);
    if (deviceId) bucket.devices.add(deviceId);
    if (bioId) bucket.bioDevices.add(bioId);
  }

  const centres = [...byCentre.keys()].sort((a, b) =>
    String(a).localeCompare(String(b), undefined, { numeric: true }),
  );

  return centres.map((centre_code) => {
    const bucket = byCentre.get(centre_code);
    return {
      date,
      shift,
      centre_code,
      unique_device_count: bucket.devices.size,
      unique_bio_device_count: bucket.bioDevices.size,
    };
  });
};
