/**
 * Exam Day date filter → Mongo match for centers with Max Day N activity that day.
 * Mirrors client date-shift key encoding (shortId + ds_* keys).
 */

const shortId = (id) =>
  String(id || '')
    .replace(/[^a-z0-9]/gi, '')
    .slice(-8) || 'x';

const makeKey = (...parts) => {
  const raw = parts
    .map((p) => shortId(p))
    .filter(Boolean)
    .join('_');
  let key = `ds_${raw}`.toLowerCase().replace(/_+/g, '_').slice(0, 40);
  if (!/^[a-z]/.test(key)) key = `d${key}`.slice(0, 40);
  return key;
};

/** Shift cell keys for one exam date (same as client shiftKeysForDate). */
export const shiftKeysForDate = (dateShiftsConfig, dateId) => {
  const id = String(dateId || '').trim();
  const shifts = Array.isArray(dateShiftsConfig?.shifts) ? dateShiftsConfig.shifts : [];
  if (!id || !shifts.length) return [];
  return shifts
    .map((s) => makeKey(id, s?.id))
    .filter((k) => /^[a-z][a-z0-9_]{0,39}$/.test(k));
};

/**
 * Centers that have at least one shift count > 0 on this exam date
 * (same rule Exam Day expand uses to skip Max Day N = 0).
 * Uses $convert so both numeric `1` and string `"1"` (paste/import) match.
 */
export const buildExamDayDateActivityMatch = (dateShiftsConfig, dateId) => {
  const keys = shiftKeysForDate(dateShiftsConfig, dateId);
  if (!keys.length) return null;
  return {
    $or: keys.map((key) => ({
      $expr: {
        $gt: [
          {
            $convert: {
              input: `$values.${key}`,
              to: 'double',
              onError: 0,
              onNull: 0,
            },
          },
          0,
        ],
      },
    })),
  };
};
