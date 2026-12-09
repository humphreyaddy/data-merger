// parse.js — turn an uploaded file into normalized tables.
//
// Every table has the shape:
//   { name: string, headers: string[], rows: Array<Record<string, string>> }
// A workbook gives one table per sheet that has data; each also carries `sheetName`.
//
// CSV / TSV / TXT  -> PapaParse (global `Papa`, loaded from vendor/papaparse.min.js)
// XLSX / XLS / ODS -> SheetJS  (global `XLSX`, loaded from vendor/xlsx.full.min.js)

const DELIMITED = new Set(['csv', 'tsv', 'txt']);
const SHEET = new Set(['xlsx', 'xls', 'ods']);

export const ACCEPTED_EXTENSIONS = [...DELIMITED, ...SHEET];

function extensionOf(filename) {
  const dot = filename.lastIndexOf('.');
  return dot === -1 ? '' : filename.slice(dot + 1).toLowerCase();
}

/** Build a clean table from a 2D array whose first row is the header; null when it holds no data. */
function tableFromAoA(name, aoa) {
  const filtered = aoa.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
  if (filtered.length === 0) return null;
  const rawHeaders = filtered[0].map((h, i) => {
    const label = String(h ?? '').trim();
    return label === '' ? `column_${i + 1}` : label;
  });
  // De-duplicate header names within a single file so row objects don't collide.
  const seen = new Map();
  const headers = rawHeaders.map((h) => {
    const count = seen.get(h) || 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h}_${count + 1}`;
  });
  const rows = filtered.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = r[i] == null ? '' : String(r[i]);
    });
    return obj;
  });
  return { name, headers, rows };
}

function parseDelimited(name, text, ext) {
  const config = {
    skipEmptyLines: 'greedy',
    delimiter: ext === 'tsv' ? '\t' : '', // '' lets PapaParse auto-detect
  };
  const result = Papa.parse(text, config);
  if (result.errors && result.errors.length) {
    const first = result.errors[0];
    // Row-level issues are common and non-fatal; only abort on a fatal delimiter error.
    if (first.type === 'Delimiter') {
      throw new Error(`Could not detect the delimiter in "${name}".`);
    }
  }
  const table = tableFromAoA(name, result.data);
  if (!table) throw new Error(`"${name}" appears to be empty.`);
  return table;
}

/**
 * Read every worksheet of a workbook. `emptySheets` names the sheets left out
 * because they hold no data.
 * @param {string} name file name
 * @param {ArrayBuffer} arrayBuffer file contents
 * @returns {{tables: Array<{name:string, sheetName:string, headers:string[], rows:object[]}>, emptySheets: string[]}}
 */
export function parseWorkbook(name, arrayBuffer) {
  const wb = XLSX.read(arrayBuffer, { type: 'array' });
  const sheets = wb.SheetNames.map((sheetName) => {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, raw: false, defval: '' });
    return { sheetName, table: tableFromAoA(name, aoa) };
  });
  // Use the sheets that have data rows. If none does, fall back to header-only
  // sheets so such a workbook still loads the way it always did.
  const withRows = sheets.filter((s) => s.table?.rows.length);
  const usable = withRows.length ? withRows : sheets.filter((s) => s.table);
  if (usable.length === 0) throw new Error(`"${name}" appears to be empty.`);
  // Label tables by sheet only when there is a choice, so single-sheet files look as before.
  const label = (sheetName) => (usable.length > 1 ? `${name} > ${sheetName}` : name);
  return {
    tables: usable.map(({ sheetName, table }) => ({ ...table, name: label(sheetName), sheetName })),
    emptySheets: sheets.filter((s) => !usable.includes(s)).map((s) => s.sheetName),
  };
}

/**
 * Read a File/Blob into normalized tables: one for a delimited file, one per
 * sheet with data for a workbook.
 * @param {File} file
 * @returns {Promise<{tables: Array<{name:string, headers:string[], rows:object[]}>, emptySheets: string[]}>}
 */
export function readFile(file) {
  const ext = extensionOf(file.name);
  if (!ACCEPTED_EXTENSIONS.includes(ext)) {
    return Promise.reject(
      new Error(`"${file.name}" is not a supported type. Use ${ACCEPTED_EXTENSIONS.join(', ')}.`)
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.onload = () => {
      try {
        if (DELIMITED.has(ext)) {
          resolve({ tables: [parseDelimited(file.name, reader.result, ext)], emptySheets: [] });
        } else {
          resolve(parseWorkbook(file.name, reader.result));
        }
      } catch (err) {
        reject(err);
      }
    };
    if (DELIMITED.has(ext)) {
      reader.readAsText(file);
    } else {
      reader.readAsArrayBuffer(file);
    }
  });
}

/** Build a normalized table from an in-memory CSV string (used by the demo data). */
export function tableFromCsvString(name, csv) {
  return parseDelimited(name, csv, 'csv');
}
