// merge.js — the core key-based join.
//
// The problem this solves: two or more spreadsheets share an ID column, but the
// rows are in different orders. Lining the files up side-by-side (position-based)
// silently misaligns the data. The fix is to match each row by the VALUE in its
// key column, not by its position — exactly what a SQL JOIN, pandas.merge(on=...),
// or R's merge(by=...) does.
//
// All functions here are pure: inputs are never mutated, new objects are returned.

/**
 * Normalize a key value for matching.
 * @param {*} value raw cell value
 * @param {{trim:boolean, caseInsensitive:boolean, ignoreZeros:boolean, ignorePunct:boolean,
 *   letterOrder:boolean, digitsOnly:boolean}} opts
 * @returns {string} the comparison key
 */
export function normalizeKey(value, opts) {
  let key = value == null ? '' : String(value);
  if (opts.trim) key = key.trim();
  if (opts.caseInsensitive) key = key.toLowerCase();
  // a plain decimal such as 1.5 is a value, not an ID with a stray dot, so it keeps its dot
  if (opts.ignorePunct && !/^\d+\.\d+$/.test(key)) key = key.replace(/[\s\-_./]/g, '');
  // zeros straight after a dot belong to a decimal (1.05), so they stay
  if (opts.ignoreZeros) key = key.replace(/(^|[^\d.])0+(?=\d)/g, '$1');
  // shortcut: handles one number followed by letters (1A), upgrade to compare every letter and
  // number run when IDs such as 1A2B turn up.
  if (opts.letterOrder) key = key.replace(/^(\d+)([a-z]+)$/i, '$2$1'); // 1A reads as A1
  // shortcut: joins every digit in the ID, so A1-2 and A12 both read as 12, upgrade to compare
  // number runs one by one when IDs hold several numbers. An ID with no digit is kept whole.
  if (opts.digitsOnly) key = key.replace(/\D/g, '') || key;            // A1 reads as 1
  return key;
}

/**
 * Build a lookup Map from key value -> first matching row, and collect the keys
 * that appeared more than once (ambiguous matches).
 * @returns {{lookup: Map<string, object>, duplicateKeys: string[], blankKeyCount: number}}
 */
function indexRows(rows, keyColumn, opts) {
  const lookup = new Map();
  const seen = new Set();
  const duplicates = new Set();
  let blankKeyCount = 0;

  for (const row of rows) {
    const norm = normalizeKey(row[keyColumn], opts);
    if (norm === '') {
      blankKeyCount += 1;
      continue;
    }
    if (seen.has(norm)) {
      duplicates.add(norm);
      continue; // keep the first occurrence
    }
    seen.add(norm);
    lookup.set(norm, row);
  }

  return { lookup, duplicateKeys: [...duplicates], blankKeyCount };
}

/**
 * Compute the output column names a table contributes (its non-key columns),
 * disambiguating any name that already exists in usedHeaders. Mutates usedHeaders
 * by design (it is the running set of taken names owned by the caller).
 * @returns {string[]} contributed header names, in source order
 */
function contributedHeaders(table, usedHeaders) {
  const headers = [];
  for (const col of table.headers) {
    if (col === table.keyColumn) continue;
    const name = usedHeaders.has(col) ? `${table.name}: ${col}` : col;
    usedHeaders.add(name);
    headers.push(name);
  }
  return headers;
}

/**
 * Merge an array of tables on a per-table key column.
 *
 * @param {Array<{name:string, headers:string[], rows:object[], keyColumn:string}>} tables
 * @param {{joinType:'left'|'inner'|'outer', trim:boolean, caseInsensitive:boolean}} options
 * @returns {{headers:string[], rows:object[], stats:object}}
 */
export function mergeTables(tables, options) {
  if (!tables || tables.length < 2) {
    throw new Error('Select at least two files to merge.');
  }
  const opts = {
    trim: options.trim !== false,
    caseInsensitive: options.caseInsensitive === true,
    ignoreZeros: options.ignoreZeros === true,
    ignorePunct: options.ignorePunct === true,
    letterOrder: options.letterOrder === true,
    digitsOnly: options.digitsOnly === true,
  };
  const joinType = options.joinType || 'left';

  const base = tables[0];
  const others = tables.slice(1);

  // Output header order: base key column, base's other columns, then each
  // subsequent table's non-key columns (collisions disambiguated by file name).
  const outHeaders = [base.keyColumn];
  const usedHeaders = new Set([base.keyColumn]);
  for (const col of base.headers) {
    if (col === base.keyColumn || usedHeaders.has(col)) continue;
    outHeaders.push(col);
    usedHeaders.add(col);
  }

  // Index every non-base table by key, and record its contributed headers.
  const indexed = others.map((t) => {
    const headers = contributedHeaders(t, usedHeaders);
    headers.forEach((h) => outHeaders.push(h));
    return { table: t, headers, ...indexRows(t.rows, t.keyColumn, opts) };
  });

  const matchedKeysPerTable = indexed.map(() => new Set());
  const baseMatchCounts = indexed.map(() => 0);

  const buildRow = (keyValue, baseRow) => {
    const out = {};
    out[base.keyColumn] = keyValue;
    if (baseRow) {
      for (const col of base.headers) {
        if (col === base.keyColumn) continue;
        // hasOwn, not `in`: a column named "constructor" must not read Object's own property
        if (!Object.hasOwn(out, col)) out[col] = baseRow[col] ?? '';
      }
    }
    const norm = normalizeKey(keyValue, opts);
    indexed.forEach((entry, i) => {
      const match = entry.lookup.get(norm);
      const srcCols = entry.table.headers.filter((h) => h !== entry.table.keyColumn);
      if (match) {
        matchedKeysPerTable[i].add(norm);
        baseMatchCounts[i] += 1;
        srcCols.forEach((srcCol, idx) => {
          out[entry.headers[idx]] = match[srcCol] ?? '';
        });
      } else {
        entry.headers.forEach((h) => {
          out[h] = '';
        });
      }
    });
    return out;
  };

  const rows = [];
  const baseSeen = new Set();

  for (const baseRow of base.rows) {
    const keyValue = baseRow[base.keyColumn];
    const norm = normalizeKey(keyValue, opts);
    if (norm === '') continue;
    baseSeen.add(norm);
    if (joinType === 'inner' && !indexed.every((entry) => entry.lookup.has(norm))) {
      continue;
    }
    rows.push(buildRow(keyValue, baseRow));
  }

  // Outer join: append rows for keys present only in the non-base tables.
  if (joinType === 'outer') {
    const extraKeys = new Map(); // norm -> original key value
    indexed.forEach((entry) => {
      for (const [norm, row] of entry.lookup.entries()) {
        if (!baseSeen.has(norm) && !extraKeys.has(norm)) {
          extraKeys.set(norm, row[entry.table.keyColumn]);
        }
      }
    });
    for (const [, keyValue] of extraKeys) {
      rows.push(buildRow(keyValue, null));
    }
  }

  const stats = {
    joinType,
    totalRows: rows.length,
    totalColumns: outHeaders.length,
    baseFile: base.name,
    baseRowCount: base.rows.length,
    perFile: indexed.map((entry, i) => ({
      name: entry.table.name,
      rowCount: entry.table.rows.length,
      matched: baseMatchCounts[i],
      unmatchedInFile: entry.table.rows.length - matchedKeysPerTable[i].size,
      duplicateKeys: entry.duplicateKeys,
      blankKeyCount: entry.blankKeyCount,
    })),
  };

  return { headers: outHeaders, rows, stats };
}
