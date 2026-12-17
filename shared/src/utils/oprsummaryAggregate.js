/**
 * Oprsummary: roll raw operator rows into Date + Shift + Center unique counts.
 * Source fields match the OprSummary device preset (INV ID, Phone, Device, Enrollment count).
 */

const trim = (value) => String(value ?? '').trim();

const enrollmentNumber = (value) => {
  const n = Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};

const bag = (row) => {
  if (!row || typeof row !== 'object') return {};
  if (row.values && typeof row.values === 'object') return { ...row, ...row.values };
  return row;
};

const groupSort = (a, b) =>
  a.date.localeCompare(b.date, undefined, { numeric: true }) ||
  a.shift.localeCompare(b.shift, undefined, { numeric: true }) ||
  a.center.localeCompare(b.center, undefined, { numeric: true });

/**
 * @param {object[]} rows Flat Mongo/API rows (or DynamicTable rows with `.values`).
 * @returns {object[]} One row per Date + Shift + Center with unique counts.
 */
export const aggregateOprsummaryRows = (rows = []) => {
  const groups = new Map();

  for (const raw of Array.isArray(rows) ? rows : []) {
    const r = bag(raw);
    const date = trim(r.date);
    const shift = trim(r.shift);
    const center = trim(r.center ?? r.center_code);
    const key = `${date}\0${shift}\0${center}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        date,
        shift,
        center,
        invIds: new Set(),
        phones: new Set(),
        devices: new Set(),
        enrolledDevices: new Set(),
      };
      groups.set(key, group);
    }

    const invId = trim(r.inv_id ?? r.invId);
    const phone = trim(r.phone);
    const device = trim(r.device);
    if (invId) group.invIds.add(invId);
    if (phone) group.phones.add(phone);
    if (device) {
      group.devices.add(device);
      if (enrollmentNumber(r.enrollment_count ?? r.enrollment) > 0) {
        group.enrolledDevices.add(device);
      }
    }
  }

  return [...groups.values()]
    .sort(groupSort)
    .map((group, index) => {
      const id = `oprsummary_${index}_${group.date}_${group.shift}_${group.center}`
        .replace(/\s+/g, '_')
        .replace(/[^\w.-]+/g, '_');
      return {
        id,
        date: group.date,
        shift: group.shift,
        center: group.center,
        inv_id: group.invIds.size,
        phone: group.phones.size,
        device: group.devices.size,
        enrollment_count: group.enrolledDevices.size,
      };
    });
};
