import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareScanButNotEnroll,
  indexEnrollmentRolls,
  missingRolls,
  presentScanCompareRows,
  scanCompareDateLabel,
} from './scanButNotEnrollCompare.js';

describe('scan but not enroll comparison', () => {
  const s1 = [
    { 'Roll Number': '0007164', 'Center Code': '101' },
    { 'Roll Number': '0007165', 'Center Code': '101' },
    { 'Roll Number': '0008001', 'Center Code': '' },
    { 'Roll Number': '0008001', 'Center Code': '202' },
  ];
  const s2 = [
    { 'Roll Number': '0007165', 'Center Code': '101' },
    { 'Roll Number': '0009000', 'Center Code': '303' },
  ];

  it('keeps the exact roll and fills a later centre', () => {
    const indexed = indexEnrollmentRolls(s1, 'Shift 1');
    assert.equal(indexed.rollToCentre.get('0007164'), '101');
    assert.equal(indexed.rollToCentre.get('0008001'), '202');
    assert.equal(indexed.stats.unique, 3);
  });

  it('finds rolls present in one shift only', () => {
    const a = indexEnrollmentRolls(s1, 'Shift 1').rollToCentre;
    const b = indexEnrollmentRolls(s2, 'Shift 2').rollToCentre;
    assert.deepEqual(
      missingRolls(a, b).map((row) => row.roll).sort(),
      ['0007164', '0008001'],
    );
    assert.deepEqual(
      missingRolls(b, a).map((row) => row.roll),
      ['0009000'],
    );
  });

  it('puts both missing lists on one centre row', () => {
    const result = compareScanButNotEnroll({
      shift1Records: s1,
      shift2Records: s2,
      shift1Id: '67350',
      shift2Id: '67351',
      runTime: '20/12/2026 14:00:00',
      date: '12/12/2026',
    });
    assert.equal(result.missingInShift2, 2);
    assert.equal(result.missingInShift1, 1);
    assert.equal(result.rows.length, 3);
    assert.deepEqual(
      result.rows.map((row) => row.center_code),
      ['101', '202', '303'],
    );
    assert.equal(result.rows[0].date, '12/12/2026');
    assert.equal(result.rows[0].enroll_in_s1_not_s2, '7164');
    assert.equal(result.rows[0].enroll_in_s2_not_s1, '');
    assert.equal(result.rows[1].enroll_in_s1_not_s2, '8001');
    assert.equal(result.rows[2].enroll_in_s2_not_s1, '9000');
    assert.equal(result.rows[2].enroll_in_s1_not_s2, '');
  });

  it('pivots the earlier missing-in rows into the four columns', () => {
    const presented = presentScanCompareRows([
      { missing_in: 'Shift 2', center_code: '101', roll_no: '7164', total: 1, sort_order: 1 },
      { missing_in: 'Shift 1', center_code: '303', roll_no: '9000', total: 1, sort_order: 2 },
      { missing_in: 'Summary', center_code: 'Shift 1 id', roll_no: '67350', sort_order: 3 },
      { missing_in: 'Summary', center_code: 'Shift 2 id', roll_no: '67351', sort_order: 4 },
    ]);
    assert.equal(presented.shift1, '67350');
    assert.equal(presented.shift2, '67351');
    assert.equal(presented.rows.length, 2);
    assert.equal(presented.rows[0].center_code, '101');
    assert.equal(presented.rows[0].enroll_in_s1_not_s2, '7164');
    assert.equal(presented.rows[1].enroll_in_s2_not_s1, '9000');
  });

  it('keeps one date when both shifts share it', () => {
    assert.equal(scanCompareDateLabel('12/12/2026', '12/12/2026'), '12/12/2026');
    assert.equal(scanCompareDateLabel('12/12/2026', '13/12/2026'), '12/12/2026 / 13/12/2026');
  });
});
