/**
 * Non Aadhaar Enrollments summary: Date + Shift + Centre Code with
 * unique Device / BioDevice counts and Photo Matched / Scanned Yes|No row counts.
 *
 * Raw rows stay in device_biometric_enrollments; this runs on read.
 */

const trim = (value) => String(value ?? '').trim();

const bag = (row) => {
  if (!row || typeof row !== 'object') return {};
  if (row.values && typeof row.values === 'object') return { ...row, ...row.values };
  return row;
};

const yesNo = (value) => {
  const v = trim(value).toLowerCase();
  if (v === 'yes' || v === 'y' || v === 'true' || v === '1') return 'yes';
  if (v === 'no' || v === 'n' || v === 'false' || v === '0') return 'no';
  return '';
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

/** Columns shown on the Non Aadhaar Enrollments summary table. */
export const NON_AADHAAR_ENROLLMENT_SUMMARY_FIELDS = [
  { id: 'nae_date', key: 'date', label: 'Date', dataType: 'date', order: 1 },
  { id: 'nae_shift', key: 'shift', label: 'Shift indicate', dataType: 'text', order: 2 },
  { id: 'nae_centre_code', key: 'centre_code', label: 'Centre Code', dataType: 'text', order: 3 },
  {
    id: 'nae_unique_device',
    key: 'unique_device_count',
    label: 'Device',
    dataType: 'number',
    order: 4,
  },
  {
    id: 'nae_unique_bio',
    key: 'unique_bio_device_count',
    label: 'BioDevice',
    dataType: 'number',
    order: 5,
  },
  {
    id: 'nae_photo_yes',
    key: 'photo_matched_yes',
    label: 'Photo Matched (Yes)',
    dataType: 'number',
    order: 6,
  },
  {
    id: 'nae_photo_no',
    key: 'photo_matched_no',
    label: 'Photo Matched (No)',
    dataType: 'number',
    order: 7,
  },
  {
    id: 'nae_scanned_yes',
    key: 'scanned_yes',
    label: 'Scanned (Yes)',
    dataType: 'number',
    order: 8,
  },
  {
    id: 'nae_scanned_no',
    key: 'scanned_no',
    label: 'Scanned (No)',
    dataType: 'number',
    order: 9,
  },
];

/**
 * @param {object[]} rows Flat biometric enrollment rows.
 * @returns {object[]} One row per Date + Shift + Centre Code.
 */
export const aggregateNonAadhaarEnrollmentRows = (rows = []) => {
  /**
   * @type {Map<string, {
   *   date: string,
   *   shift: string,
   *   centre_code: string,
   *   devices: Set<string>,
   *   bioDevices: Set<string>,
   *   photoYes: number,
   *   photoNo: number,
   *   scannedYes: number,
   *   scannedNo: number,
   * }>}
   */
  const groups = new Map();

  for (const raw of Array.isArray(rows) ? rows : []) {
    const r = bag(raw);
    const date = trim(r.date);
    const shift = trim(r.shift);
    const centre_code = trim(r.centre_code ?? r.center_code ?? r.center);
    const key = `${date}\0${shift}\0${centre_code}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        date,
        shift,
        centre_code,
        devices: new Set(),
        bioDevices: new Set(),
        photoYes: 0,
        photoNo: 0,
        scannedYes: 0,
        scannedNo: 0,
      };
      groups.set(key, group);
    }

    // TrustView biometric CSV headers are "Device" and "BioDevice".
    const deviceId = trim(
      r.Device ?? r.device_id ?? r.device ?? r['Device ID'] ?? r.DeviceID,
    );
    const bioId = trim(
      r.BioDevice ??
        r.biodevice ??
        r.bio_device_id ??
        r.bio_device ??
        r['Bio Device ID'],
    );
    if (deviceId) group.devices.add(deviceId);
    if (bioId) group.bioDevices.add(bioId);

    const photo = yesNo(r.photo_matched ?? r['Photo matched'] ?? r['Photo Matched']);
    if (photo === 'yes') group.photoYes += 1;
    else if (photo === 'no') group.photoNo += 1;

    const scanned = yesNo(r.scanned ?? r.Scanned);
    if (scanned === 'yes') group.scannedYes += 1;
    else if (scanned === 'no') group.scannedNo += 1;
  }

  return [...groups.values()]
    .sort(groupSort)
    .map((group, index) => {
      const id =
        `non_aadhaar_${index}_${group.date}_${group.shift}_${group.centre_code}`
          .replace(/\s+/g, '_')
          .replace(/[^\w.-]+/g, '_');
      return {
        id,
        date: group.date,
        shift: group.shift,
        centre_code: group.centre_code,
        unique_device_count: group.devices.size,
        unique_bio_device_count: group.bioDevices.size,
        // Keep preset-friendly aliases used on the tab before.
        biodevice: group.bioDevices.size,
        photo_matched_yes: group.photoYes,
        photo_matched_no: group.photoNo,
        scanned_yes: group.scannedYes,
        scanned_no: group.scannedNo,
      };
    });
};
