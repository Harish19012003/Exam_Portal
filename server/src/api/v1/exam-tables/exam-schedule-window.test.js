import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveExamScheduleFields,
  matchExamScheduleWindow,
  toDayKey,
  todayKeyInTz,
} from './exam-schedule-window.js';

// Re-implement addDays locally for assertions (module keeps it private).
const addDays = (dayKey, delta) => {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
};

describe('exam schedule window gate', () => {
  const fields = [
    { key: 'start_date', dataType: 'date', scheduleRole: 'start' },
    { key: 'end_date', dataType: 'date', scheduleRole: 'end' },
  ];

  it('resolves schedule roles', () => {
    assert.deepEqual(resolveExamScheduleFields(fields), {
      startKey: 'start_date',
      endKey: 'end_date',
    });
  });

  it('matches today when span covers today', () => {
    const today = todayKeyInTz('Asia/Kolkata', new Date('2026-04-15T10:00:00+05:30'));
    const values = {
      start_date: addDays(today, -2),
      end_date: addDays(today, 2),
    };
    // Force "now" via matching against known today by constructing window with that calendar day.
    // matchExamScheduleWindow uses env TZ + Date — stub by using values relative to real today.
    const realToday = todayKeyInTz();
    const v = {
      start_date: addDays(realToday, -1),
      end_date: addDays(realToday, 1),
    };
    assert.equal(matchExamScheduleWindow(v, fields), 'today');
  });

  it('matches last7 when end is recent but span does not cover today', () => {
    const realToday = todayKeyInTz();
    const v = {
      start_date: addDays(realToday, -10),
      end_date: addDays(realToday, -3),
    };
    assert.equal(matchExamScheduleWindow(v, fields), 'last7');
  });

  it('matches upcoming when start is after today', () => {
    const realToday = todayKeyInTz();
    const v = {
      start_date: addDays(realToday, 2),
      end_date: addDays(realToday, 5),
    };
    assert.equal(matchExamScheduleWindow(v, fields), 'upcoming');
  });

  it('parses day keys', () => {
    assert.equal(toDayKey('2026-12-01T15:00:00Z'), '2026-12-01');
    assert.equal(toDayKey(''), '');
  });
});
