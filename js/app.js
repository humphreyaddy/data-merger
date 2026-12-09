// app.js — UI orchestration: load files, pick key columns, merge, preview, download.

import { readFile, tableFromCsvString, ACCEPTED_EXTENSIONS } from './parse.js';
import { mergeTables } from './merge.js';
import { rankColumns, defaultKey } from './keys.js';
import { downloadCSV, downloadTSV, downloadXLSX } from './export.js';
import { SAMPLE_FILES } from './samples.js';

const PREVIEW_ROW_LIMIT = 50;

// --- State (kept minimal; tables are replaced, never mutated in place) ---
// A table is { id, name, headers, rows, keyColumn, selected, book }. `book` is null
// for a plain file, or { id, name, emptySheets } shared by the sheets of one
// multi-sheet workbook. Only selected (ticked) tables take part in a merge.
// `keyPinned` is set once the user picks a match column by hand.
let tables = [];
let lastMerge = null; // { headers, rows, stats }
let nextId = 1;

const activeTables = () => tables.filter((t) => t.selected);

// --- Element references ---
const el = (id) => document.getElementById(id);
const fileInput = el('file-input');
const dropZone = el('drop-zone');
const fileList = el('file-list');
const optionsPanel = el('options-panel');
const mergeBtn = el('merge-btn');
const clearBtn = el('clear-btn');
const exampleBtn = el('example-btn');
const resultSection = el('result-section');
const statsPanel = el('stats-panel');
const previewWrap = el('preview-wrap');
const messageBar = el('message-bar');

// --- Messaging ---
function showMessage(text, kind = 'error') {
  messageBar.textContent = text;
  messageBar.className = `message-bar ${kind}`;
  messageBar.hidden = false;
}
function clearMessage() {
  messageBar.hidden = true;
  messageBar.textContent = '';
}

// --- Key-column auto-detection ---
// Re-guess match columns from the ticked tables, leaving alone any the user chose by hand.
function refreshDefaultKeys() {
  const ranked = rankColumns(activeTables());
  tables = tables.map((t) => (t.keyPinned ? t : { ...t, keyColumn: defaultKey(t, ranked) }));
}

// --- Adding files ---
async function addFiles(fileObjs) {
  clearMessage();
  for (const file of fileObjs) {
    try {
      const { tables: parsed, emptySheets } = await readFile(file);
      // A workbook with several data sheets gets a tick list; each sheet is its own table.
      const book = parsed.length > 1 ? { id: nextId++, name: file.name, emptySheets } : null;
      tables = [
        ...tables,
        ...parsed.map((t) => ({ id: nextId++, ...t, keyColumn: t.headers[0], selected: true, book })),
      ];
    } catch (err) {
      showMessage(err.message);
    }
  }
  refreshDefaultKeys();
  render();
}

function addTables(rawTables) {
  for (const t of rawTables) {
    tables = [...tables, { id: nextId++, ...t, keyColumn: t.headers[0], selected: true, book: null }];
  }
  refreshDefaultKeys();
  render();
}

function removeTables(shouldRemove) {
  tables = tables.filter((t) => !shouldRemove(t));
  refreshDefaultKeys();
  if (tables.length === 0) {
    resultSection.hidden = true;
    lastMerge = null;
  }
  render();
}

function setSelected(id, selected) {
  tables = tables.map((t) => (t.id === id ? { ...t, selected } : t));
  refreshDefaultKeys();
  // The merged result on screen no longer matches what is ticked.
  resultSection.hidden = true;
  lastMerge = null;
  render();
}

function removeTable(id) {
  const isSheet = Boolean(tables.find((t) => t.id === id)?.book);
  // A workbook sheet is only unticked, so it stays in the tick list and can be added back.
  if (isSheet) setSelected(id, false);
  else removeTables((t) => t.id === id);
}

function setKeyColumn(id, column) {
  tables = tables.map((t) => (t.id === id ? { ...t, keyColumn: column, keyPinned: true } : t));
}

// --- Rendering ---
function render() {
  renderFileCards();
  const ready = activeTables().length >= 2;
  optionsPanel.hidden = tables.length === 0;
  mergeBtn.disabled = !ready;
  clearBtn.hidden = tables.length === 0;
  el('merge-hint').hidden = tables.length === 0 || ready;
}

// Tick list for one multi-sheet workbook: choose which of its sheets to merge.
function sheetPickerCard(book) {
  const sheets = tables.filter((t) => t.book?.id === book.id);
  const boxes = sheets
    .map((t) => `
      <label>
        <input type="checkbox" data-sheet="${t.id}"${t.selected ? ' checked' : ''} />
        ${escapeHtml(t.sheetName)}
        <span class="file-meta">${t.rows.length} rows × ${t.headers.length} columns</span>
      </label>`)
    .join('');
  const skipped = book.emptySheets.length
    ? `<div class="file-meta">Sheets with no data skipped: ${book.emptySheets.map(escapeHtml).join(', ')}</div>`
    : '';

  const card = document.createElement('div');
  card.className = 'file-card sheet-picker';
  card.innerHTML = `
    <div class="file-card-head">
      <div>
        <div class="file-name">${escapeHtml(book.name)}</div>
        <div class="file-meta">${sheets.length} sheets with data. Tick the ones to merge.</div>
      </div>
      <button class="icon-btn" data-remove-book="${book.id}" aria-label="Remove ${escapeHtml(book.name)}">×</button>
    </div>
    <fieldset class="sheet-list">
      <legend class="visually-hidden">Sheets in ${escapeHtml(book.name)}</legend>
      ${boxes}
    </fieldset>
    ${skipped}
  `;
  return card;
}

function renderFileCards() {
  fileList.innerHTML = '';
  const books = new Map(tables.filter((t) => t.book).map((t) => [t.book.id, t.book]));
  books.forEach((book) => fileList.appendChild(sheetPickerCard(book)));

  activeTables().forEach((t, idx) => {
    const card = document.createElement('div');
    card.className = 'file-card';

    const badge = idx === 0 ? '<span class="badge">base file</span>' : '';
    const select = t.headers
      .map((h) => `<option value="${escapeHtml(h)}"${h === t.keyColumn ? ' selected' : ''}>${escapeHtml(h)}</option>`)
      .join('');

    card.innerHTML = `
      <div class="file-card-head">
        <div>
          <div class="file-name">${escapeHtml(t.name)} ${badge}</div>
          <div class="file-meta">${t.rows.length} rows × ${t.headers.length} columns</div>
        </div>
        <button class="icon-btn" data-remove="${t.id}" aria-label="${t.book ? 'Untick' : 'Remove'} ${escapeHtml(t.name)}">×</button>
      </div>
      <label class="key-label">
        Match on column:
        <select data-key="${t.id}">${select}</select>
      </label>
      <div class="key-preview" id="preview-${t.id}"></div>
    `;
    fileList.appendChild(card);
  });

  fileList.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      removeTable(Number(btn.dataset.remove));
      // An unticked sheet's card is gone; move keyboard focus to its box in the tick list.
      fileList.querySelector(`[data-sheet="${btn.dataset.remove}"]`)?.focus();
    });
  });
  fileList.querySelectorAll('[data-remove-book]').forEach((btn) => {
    const bookId = Number(btn.dataset.removeBook);
    btn.addEventListener('click', () => removeTables((t) => t.book?.id === bookId));
  });
  fileList.querySelectorAll('[data-sheet]').forEach((box) => {
    box.addEventListener('change', () => {
      setSelected(Number(box.dataset.sheet), box.checked);
      // The list was redrawn; put keyboard focus back on the box just used.
      fileList.querySelector(`[data-sheet="${box.dataset.sheet}"]`)?.focus();
    });
  });
  fileList.querySelectorAll('[data-key]').forEach((sel) => {
    sel.addEventListener('change', () => {
      setKeyColumn(Number(sel.dataset.key), sel.value);
      renderKeyPreview(Number(sel.dataset.key));
    });
  });

  activeTables().forEach((t) => renderKeyPreview(t.id));
}

const PREVIEW_VALUE_COUNT = 6;

// Compute a quick QC summary of the selected key column: a few sample values,
// how many are unique, and how many are blank. Lets the user confirm they
// picked a sensible column to match on before merging.
function keyStats(table) {
  const total = table.rows.length;
  const seen = new Set();
  const samples = [];
  let blanks = 0;
  for (const row of table.rows) {
    const raw = row[table.keyColumn];
    const value = raw == null ? '' : String(raw).trim();
    if (value === '') {
      blanks += 1;
      continue;
    }
    if (!seen.has(value)) {
      seen.add(value);
      if (samples.length < PREVIEW_VALUE_COUNT) samples.push(value);
    }
  }
  return { total, unique: seen.size, blanks, samples };
}

function renderKeyPreview(id) {
  const target = document.getElementById(`preview-${id}`);
  const table = tables.find((t) => t.id === id);
  if (!target || !table) return;

  const { total, unique, blanks, samples } = keyStats(table);
  const chips = samples
    .map((v) => `<span class="chip">${escapeHtml(v.length > 28 ? `${v.slice(0, 27)}…` : v)}</span>`)
    .join('');
  const more = unique > samples.length ? `<span class="chip chip-more">+${unique - samples.length} more</span>` : '';

  const flags = [];
  if (unique < total - blanks) {
    flags.push(`<span class="qc-flag warn">⚠ ${total - blanks - unique} duplicate value(s)</span>`);
  }
  if (blanks > 0) {
    flags.push(`<span class="qc-flag warn">⚠ ${blanks} blank</span>`);
  }
  if (flags.length === 0 && total > 0) {
    flags.push('<span class="qc-flag ok">✓ all values unique</span>');
  }

  target.innerHTML = `
    <div class="preview-head">Values in <strong>${escapeHtml(table.keyColumn)}</strong>
      <span class="preview-count">${unique} unique / ${total} rows</span>
    </div>
    <div class="chip-row">${chips || '<span class="chip chip-empty">no values</span>'}${more}</div>
    <div class="qc-flags">${flags.join('')}</div>
  `;
}

// --- Merge ---
function currentOptions() {
  return {
    joinType: document.querySelector('input[name="join"]:checked').value,
    trim: el('opt-trim').checked,
    caseInsensitive: el('opt-case').checked,
  };
}

function doMerge() {
  clearMessage();
  try {
    lastMerge = mergeTables(activeTables(), currentOptions());
    renderResult(lastMerge);
    resultSection.hidden = false;
    resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showMessage(err.message);
  }
}

function renderResult({ headers, rows, stats }) {
  renderStats(stats);
  renderPreview(headers, rows);
}

function renderStats(stats) {
  const joinLabel = { left: 'Keep all rows from base file', inner: 'Only rows in every file', outer: 'Keep all rows from all files' }[stats.joinType];
  const warnings = [];
  stats.perFile.forEach((f) => {
    if (f.unmatchedInFile > 0) {
      warnings.push(`${f.unmatchedInFile} row(s) in <strong>${escapeHtml(f.name)}</strong> had no match in the base file.`);
    }
    if (f.duplicateKeys.length > 0) {
      warnings.push(`<strong>${escapeHtml(f.name)}</strong> has duplicate key values (first match used): ${f.duplicateKeys.slice(0, 5).map(escapeHtml).join(', ')}${f.duplicateKeys.length > 5 ? '…' : ''}.`);
    }
    if (f.blankKeyCount > 0) {
      warnings.push(`${f.blankKeyCount} row(s) in <strong>${escapeHtml(f.name)}</strong> had a blank key and were skipped.`);
    }
  });

  const matchLines = stats.perFile
    .map((f) => `<li><span class="ok">✓</span> ${f.matched} of ${stats.baseRowCount} base rows matched <strong>${escapeHtml(f.name)}</strong></li>`)
    .join('');

  statsPanel.innerHTML = `
    <div class="stats-summary">
      <span class="stat"><span class="stat-num">${stats.totalRows}</span> rows</span>
      <span class="stat"><span class="stat-num">${stats.totalColumns}</span> columns</span>
      <span class="stat">${escapeHtml(joinLabel)}</span>
    </div>
    <ul class="match-list">${matchLines}</ul>
    ${warnings.length ? `<div class="warnings"><strong>Heads up:</strong><ul>${warnings.map((w) => `<li>${w}</li>`).join('')}</ul></div>` : ''}
  `;
}

function renderPreview(headers, rows) {
  const shown = rows.slice(0, PREVIEW_ROW_LIMIT);
  const thead = `<tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`;
  const tbody = shown
    .map((row) => `<tr>${headers.map((h) => `<td>${escapeHtml(row[h] ?? '')}</td>`).join('')}</tr>`)
    .join('');
  const more = rows.length > PREVIEW_ROW_LIMIT
    ? `<p class="preview-note">Showing first ${PREVIEW_ROW_LIMIT} of ${rows.length} rows. Download to get the full result.</p>`
    : '';
  previewWrap.innerHTML = `<div class="table-scroll"><table class="preview-table"><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>${more}`;
}

// --- Utilities ---
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

// --- Wiring ---
function wireEvents() {
  fileInput.addEventListener('change', (e) => {
    addFiles([...e.target.files]);
    fileInput.value = ''; // allow re-selecting the same file
  });

  ['dragenter', 'dragover'].forEach((evt) =>
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.add('drag');
    })
  );
  ['dragleave', 'drop'].forEach((evt) =>
    dropZone.addEventListener(evt, (e) => {
      e.preventDefault();
      dropZone.classList.remove('drag');
    })
  );
  dropZone.addEventListener('drop', (e) => {
    if (e.dataTransfer?.files?.length) addFiles([...e.dataTransfer.files]);
  });
  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  mergeBtn.addEventListener('click', doMerge);
  clearBtn.addEventListener('click', () => {
    tables = [];
    lastMerge = null;
    resultSection.hidden = true;
    clearMessage();
    render();
  });

  exampleBtn.addEventListener('click', () => {
    tables = [];
    lastMerge = null;
    clearMessage();
    try {
      const loaded = SAMPLE_FILES.map((f) => tableFromCsvString(f.name, f.csv));
      addTables(loaded);
      showMessage('Loaded 3 example files. Their rows are in different orders on purpose — press Merge to line them up by sample_id.', 'info');
    } catch (err) {
      showMessage(err.message);
    }
  });

  el('dl-csv').addEventListener('click', () => lastMerge && downloadCSV(lastMerge.headers, lastMerge.rows));
  el('dl-tsv').addEventListener('click', () => lastMerge && downloadTSV(lastMerge.headers, lastMerge.rows));
  el('dl-xlsx').addEventListener('click', () => lastMerge && downloadXLSX(lastMerge.headers, lastMerge.rows));

  el('accepted-list').textContent = ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join('  ');
}

wireEvents();
render();
