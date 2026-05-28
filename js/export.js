// export.js — turn a merged table into a downloadable file.
//
// Input: { headers: string[], rows: Array<Record<string, string>> }
// Uses SheetJS (global `XLSX`) for XLSX output and a plain Blob for CSV/TSV.

function aoaFrom(headers, rows) {
  return [headers, ...rows.map((row) => headers.map((h) => row[h] ?? ''))];
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke on the next tick so the click has time to start the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function toDelimitedString(headers, rows, delimiter) {
  const escape = (value) => {
    const str = String(value ?? '');
    if (str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = aoaFrom(headers, rows).map((row) => row.map(escape).join(delimiter));
  return lines.join('\r\n');
}

export function downloadCSV(headers, rows, filename = 'merged.csv') {
  const blob = new Blob([toDelimitedString(headers, rows, ',')], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerDownload(blob, filename);
}

export function downloadTSV(headers, rows, filename = 'merged.tsv') {
  const blob = new Blob([toDelimitedString(headers, rows, '\t')], {
    type: 'text/tab-separated-values;charset=utf-8;',
  });
  triggerDownload(blob, filename);
}

export function downloadXLSX(headers, rows, filename = 'merged.xlsx') {
  const ws = XLSX.utils.aoa_to_sheet(aoaFrom(headers, rows));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Merged');
  XLSX.writeFile(wb, filename);
}
