// Checks for the Match check (why IDs found no partner, and the one-click fixes) and for the
// looser matching options, run against the made-up example files.
// Run from the repo root:  node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// parse.js and samples.js expect the two vendored libraries as browser globals.
const require = createRequire(import.meta.url);
globalThis.XLSX = require('../vendor/xlsx.full.min.js');
globalThis.Papa = require('../vendor/papaparse.min.js');
const { diagnose, FIXES } = await import('../js/look-d.js');
const { mergeTables, normalizeKey } = await import('../js/merge.js');
const { parseWorkbook, tableFromCsvString } = await import('../js/parse.js');
const { SAMPLE_FILES, STAFF_FILES, STYLE_FILES, staffWorkbookFile } = await import('../js/samples.js');

const withKey = (t) => ({ ...t, keyColumn: t.headers[0] });
const table = ({ name, csv }) => withKey(tableFromCsvString(name, csv));
const OFF = {
  trim: true, caseInsensitive: false, ignoreZeros: false, ignorePunct: false, letterOrder: false, digitsOnly: false,
};
const STAFF_FIXES = { ...OFF, caseInsensitive: true, ignoreZeros: true, ignorePunct: true };
const causesOf = (result) => result.causes.map((c) => [FIXES[c.fix].flag, c.pairs.length]);

test('staff example: lost leading zeros are named as the cause, and a swapped letter as a typo', () => {
  const [staff, payroll] = STAFF_FILES.map(table);

  const result = diagnose(staff, payroll, OFF);

  assert.deepEqual([result.matched, result.total], [9, 12]);
  assert.deepEqual(causesOf(result), [['ignoreZeros', 2]]);
  assert.deepEqual(result.typos, [['EMP-1O42', 'EMP-1042']]);
  assert.deepEqual([result.spare, result.waiting], [[], []]);
});

test('staff example: case and dashes are named, and IDs with no partner are listed, not guessed', () => {
  const [staff, , training] = STAFF_FILES.map(table);

  const result = diagnose(staff, training, OFF);

  assert.equal(result.matched, 4);
  assert.deepEqual(causesOf(result), [['caseInsensitive', 4], ['ignorePunct', 2]]);
  assert.deepEqual(result.typos, []);
  assert.deepEqual([result.spare, result.waiting], [['EMP-1777'], ['EMP-1219', 'EMP-1396']]);
});

test('staff example: with the fixes on, the Match check and the merge agree', () => {
  const [staff, payroll, training] = STAFF_FILES.map(table);

  const merged = mergeTables([staff, payroll, training], { joinType: 'left', ...STAFF_FIXES });

  assert.equal(diagnose(staff, payroll, STAFF_FIXES).matched, 11);
  assert.equal(diagnose(staff, training, STAFF_FIXES).matched, 10);
  assert.deepEqual(diagnose(staff, training, STAFF_FIXES).causes, []);
  assert.equal(merged.rows.length, 12);
  assert.deepEqual(merged.stats.perFile.map((f) => f.matched), [11, 10]);
  assert.equal(merged.rows.filter((row) => Object.values(row).includes('')).length, 3);
});

test('lab example: every row matches and the one extra ID is reported', () => {
  const [metadata, typing, resistance] = SAMPLE_FILES.map(table);

  const result = diagnose(metadata, resistance, OFF);

  assert.equal(diagnose(metadata, typing, OFF).matched, 12);
  assert.deepEqual([result.matched, result.spare, result.waiting, result.typos], [12, ['S013'], [], []]);
});

test('IDs written A1, 1A and 1 in three files: each difference gets its own fix', () => {
  const [register, results, attendance] = STYLE_FILES.map(table);

  const letterMoved = diagnose(register, results, OFF);
  const letterDropped = diagnose(register, attendance, OFF);

  assert.equal(letterMoved.matched, 0);
  assert.deepEqual(causesOf(letterMoved), [['letterOrder', 6]]);
  assert.deepEqual([letterMoved.typos, letterMoved.spare, letterMoved.waiting, letterMoved.repeats], [[], [], [], []]);
  assert.deepEqual(causesOf(letterDropped), [['digitsOnly', 5]]);
});

test('a repeated ID and a missing ID are reported, never paired by guessing', () => {
  const [register, , attendance] = STYLE_FILES.map(table); // attendance holds 12 twice and no 13

  const result = diagnose(register, attendance, OFF);

  assert.deepEqual([result.typos, result.spare, result.waiting, result.repeats], [[], [], ['A13'], ['12']]);
});

test('IDs written three ways merge once both fixes are on', () => {
  const tables = STYLE_FILES.map(table);
  const fixed = { ...OFF, letterOrder: true, digitsOnly: true };

  const merged = mergeTables(tables, { joinType: 'left', ...fixed });

  assert.equal(merged.rows.length, 6);
  assert.deepEqual(merged.stats.perFile.map((f) => f.matched), [6, 5]);
  assert.equal(merged.rows.find((row) => row.ID === 'A13').days_present, '');
});

test('numbers-only is not offered when it would make two IDs of one file the same', () => {
  const risky = table({ name: 'risky.csv', csv: 'ID,v\nA1,x\nB1,y\nA2,z' });
  const plain = table({ name: 'plain.csv', csv: 'ID,w\n1,x\n2,y' });

  const result = diagnose(risky, plain, OFF);

  assert.deepEqual(result.causes, []);
});

test('ignoring leading zeros leaves the zeros inside a decimal alone', () => {
  const opts = { ...OFF, ignoreZeros: true };

  assert.equal(normalizeKey('007', opts), '7');
  assert.equal(normalizeKey('EMP-0731', opts), 'EMP-731');
  assert.notEqual(normalizeKey('1.05', opts), normalizeKey('1.5', opts));
});

test('ignoring dashes, dots and spaces leaves a plain decimal alone', () => {
  const opts = { ...OFF, ignorePunct: true };

  assert.equal(normalizeKey('EMP-11 63', opts), 'EMP1163');
  assert.notEqual(normalizeKey('1.5', opts), normalizeKey('15', opts));
});

test('the workbook example holds the staff files as three sheets and merges to the same table', async () => {
  const file = staffWorkbookFile();

  const { tables } = parseWorkbook(file.name, await file.arrayBuffer());
  const fromBook = mergeTables(tables.map(withKey), { joinType: 'left', ...STAFF_FIXES });
  const fromFiles = mergeTables(STAFF_FILES.map(table), { joinType: 'left', ...STAFF_FIXES });

  assert.deepEqual(tables.map((t) => t.name), [
    'staff-records.xlsx > Staff', 'staff-records.xlsx > Payroll', 'staff-records.xlsx > Training',
  ]);
  assert.deepEqual(fromBook.rows, fromFiles.rows);
});

test('a first-file column named constructor keeps its own values', () => {
  const base = table({ name: 'a.csv', csv: 'id,constructor\n1,yes\n2,no' });
  const other = table({ name: 'b.csv', csv: 'id,v\n1,x' });

  const merged = mergeTables([base, other], { joinType: 'left', ...OFF });

  assert.deepEqual(merged.rows.map((r) => r.constructor), ['yes', 'no']);
});
