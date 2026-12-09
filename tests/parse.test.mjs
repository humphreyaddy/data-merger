// Checks for reading multi-sheet workbooks.
// Run from the repo root:  node --test
// Needs Node 22.7 or newer (it loads the browser ES modules in js/ directly).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

// parse.js expects SheetJS as a browser global.
globalThis.XLSX = createRequire(import.meta.url)('../vendor/xlsx.full.min.js');
const { parseWorkbook } = await import('../js/parse.js');
const { mergeTables } = await import('../js/merge.js');

const METADATA = [['sample_id', 'region'], ['S001', 'North'], ['S002', 'East'], ['S003', 'South']];
// Same IDs, deliberately in a different row order.
const TYPING = [['sample_id', 'serotype'], ['S003', 'Kentucky'], ['S001', 'Enteritidis'], ['S002', 'Typhimurium']];
const RESISTANCE = [['sample_id', 'ampicillin'], ['S002', 'Resistant'], ['S003', 'Susceptible'], ['S001', 'Resistant']];

/** Build an in-memory .xlsx from { sheetName: rows } and return its bytes. */
function workbook(sheets) {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  }
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

test('returns one table per sheet that has data and reports blank sheets', () => {
  const bytes = workbook({ Metadata: METADATA, Blank: [], Typing: TYPING, Resistance: RESISTANCE });

  const { tables, emptySheets } = parseWorkbook('book.xlsx', bytes);

  assert.deepEqual(tables.map((t) => t.sheetName), ['Metadata', 'Typing', 'Resistance']);
  assert.deepEqual(tables.map((t) => t.name), ['book.xlsx > Metadata', 'book.xlsx > Typing', 'book.xlsx > Resistance']);
  assert.deepEqual(emptySheets, ['Blank']);
  assert.deepEqual(tables[1].headers, ['sample_id', 'serotype']);
  assert.equal(tables[1].rows.length, 3);
});

test('two sheets of one workbook join by ID, not by row position', () => {
  const { tables } = parseWorkbook('book.xlsx', workbook({ Metadata: METADATA, Typing: TYPING }));

  const merged = mergeTables(
    tables.map((t) => ({ ...t, keyColumn: 'sample_id' })),
    { joinType: 'left' }
  );

  assert.deepEqual(merged.rows, [
    { sample_id: 'S001', region: 'North', serotype: 'Enteritidis' },
    { sample_id: 'S002', region: 'East', serotype: 'Typhimurium' },
    { sample_id: 'S003', region: 'South', serotype: 'Kentucky' },
  ]);
});

test('a workbook with a single data sheet keeps the plain file name', () => {
  const { tables, emptySheets } = parseWorkbook('single.xlsx', workbook({ Data: METADATA, Sheet2: [] }));

  assert.equal(tables.length, 1);
  assert.equal(tables[0].name, 'single.xlsx');
  assert.deepEqual(emptySheets, ['Sheet2']);
});

test('a sheet with headers but no rows is skipped when another sheet has data', () => {
  const bytes = workbook({ Template: [['sample_id', 'region']], Data: METADATA });

  const { tables, emptySheets } = parseWorkbook('book.xlsx', bytes);

  assert.deepEqual(tables.map((t) => t.sheetName), ['Data']);
  assert.equal(tables[0].name, 'book.xlsx');
  assert.deepEqual(emptySheets, ['Template']);
});

test('a workbook holding only header rows still loads, as it did before', () => {
  const { tables } = parseWorkbook('headers.xlsx', workbook({ Sheet1: [['sample_id', 'region']] }));

  assert.equal(tables.length, 1);
  assert.deepEqual(tables[0].headers, ['sample_id', 'region']);
  assert.equal(tables[0].rows.length, 0);
});

test('a workbook with no data on any sheet is rejected', () => {
  const bytes = workbook({ Sheet1: [], Sheet2: [] });

  assert.throws(() => parseWorkbook('blank.xlsx', bytes), /appears to be empty/);
});
