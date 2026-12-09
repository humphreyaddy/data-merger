// app.js — UI orchestration: load files, pick key columns, merge, preview, download.

import { readFile, tableFromCsvString, ACCEPTED_EXTENSIONS } from './parse.js';
import { mergeTables } from './merge.js';
import { rankColumns, defaultKey } from './keys.js';
import { downloadCSV, downloadTSV, downloadXLSX } from './export.js';
import { SAMPLE_FILES, STAFF_FILES, STYLE_FILES, staffWorkbookFile } from './samples.js';
import { ICONS, SOURCE_COLOURS, escapeHtml, srcDot } from './dom.js';
import { FIXES, filterRows, initLookD, renderCheck, syncSteps } from './look-d.js';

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
  dropResult();
  render();
}

// A merged table on screen stops being true once the files or ticked sheets change.
function dropResult() {
  resultSection.hidden = true;
  lastMerge = null;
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
  dropResult();
  render();
}

function setSelected(id, selected) {
  tables = tables.map((t) => (t.id === id ? { ...t, selected } : t));
  refreshDefaultKeys();
  dropResult();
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
  el('match-stage').hidden = tables.length === 0;
  refreshCheck();
}

// Look D: the join map and the Match check follow every change to files, columns or options.
function refreshCheck() {
  renderCheck(activeTables(), currentOptions());
  syncState();
}

// A changed column or option also redraws a merged table that is already on screen.
function resync() {
  refreshCheck();
  if (lastMerge) doMerge({ scroll: false });
}

// Lets the stylesheet react to where the user is: nothing loaded, files loaded, or merged.
function syncState() {
  document.body.dataset.state = tables.length === 0 ? 'empty' : resultSection.hidden ? 'loaded' : 'merged';
  syncSteps(document.body.dataset.state, activeTables().length >= 2);
}

// Tick list for one multi-sheet workbook: choose which of its sheets to merge.
function sheetPickerCard(book) {
  const sheets = tables.filter((t) => t.book?.id === book.id);
  const active = activeTables();
  const boxes = sheets
    .map((t) => `
      <label${t.selected ? ` data-src="${active.indexOf(t) % SOURCE_COLOURS}"` : ''}>
        <input type="checkbox" data-sheet="${t.id}"${t.selected ? ' checked' : ''} />
        ${t.selected ? srcDot(active.indexOf(t)) : ''}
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
      <button class="icon-btn" data-remove-book="${book.id}" aria-label="Remove ${escapeHtml(book.name)}">${ICONS.close}</button>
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
    card.dataset.src = idx % SOURCE_COLOURS;

    const badge = idx === 0 ? '<span class="badge">first file</span>' : '';
    const select = t.headers
      .map((h) => `<option value="${escapeHtml(h)}"${h === t.keyColumn ? ' selected' : ''}>${escapeHtml(h)}</option>`)
      .join('');

    card.innerHTML = `
      <div class="file-card-head">
        <div>
          <div class="file-name"><span class="file-label">${srcDot(idx)}${escapeHtml(t.name)}</span> ${badge}</div>
          <div class="file-meta">${t.rows.length} rows × ${t.headers.length} columns</div>
        </div>
        <button class="icon-btn" data-remove="${t.id}" aria-label="${t.book ? 'Untick' : 'Remove'} ${escapeHtml(t.name)}">${ICONS.close}</button>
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
      resync();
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
    flags.push(`<span class="qc-flag warn">${ICONS.alert} ${total - blanks - unique} duplicate value(s)</span>`);
  }
  if (blanks > 0) {
    flags.push(`<span class="qc-flag warn">${ICONS.alert} ${blanks} blank</span>`);
  }
  if (flags.length === 0 && total > 0) {
    flags.push(`<span class="qc-flag ok">${ICONS.check} all values unique</span>`);
  }

  target.innerHTML = `
    <div class="preview-head"><span>Values in <strong>${escapeHtml(table.keyColumn)}</strong></span>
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
    ignoreZeros: el('opt-zeros').checked,
    ignorePunct: el('opt-punct').checked,
    letterOrder: el('opt-letters').checked,
    digitsOnly: el('opt-digits').checked,
  };
}

function doMerge({ scroll = true } = {}) {
  clearMessage();
  try {
    const sources = activeTables();
    lastMerge = mergeTables(sources, currentOptions());
    renderResult(lastMerge, sources);
    resultSection.hidden = false;
    syncState();
    if (scroll) resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    showMessage(err.message);
  }
}

function renderResult({ headers, rows, stats }, sources) {
  renderStats(stats, sources[0].keyColumn);
  renderPreview(headers, rows, sources);
}

function renderStats(stats, keyColumn) {
  const joinLabel = { left: 'Every row of the first file is kept', inner: 'Only rows found in every file are kept', outer: 'Every row from every file is kept' }[stats.joinType];
  const rowsIn = (n, name) => `${n} ${n === 1 ? 'row' : 'rows'} in <strong>${escapeHtml(name)}</strong>`;
  const warnings = [];
  stats.perFile.forEach((f) => {
    if (f.unmatchedInFile > 0) {
      warnings.push(`${rowsIn(f.unmatchedInFile, f.name)} found no match in the first file.`);
    }
    if (f.duplicateKeys.length > 0) {
      warnings.push(`<strong>${escapeHtml(f.name)}</strong> repeats some IDs (the first row of each is used): ${f.duplicateKeys.slice(0, 5).map(escapeHtml).join(', ')}${f.duplicateKeys.length > 5 ? '…' : ''}.`);
    }
    if (f.blankKeyCount > 0) {
      warnings.push(`${rowsIn(f.blankKeyCount, f.name)} had a blank ID and were skipped.`);
    }
  });

  const matchLines = stats.perFile
    .map((f, i) => {
      const full = f.matched === stats.baseRowCount;
      const share = stats.baseRowCount ? (f.matched / stats.baseRowCount) * 100 : 0;
      return `<li data-src="${(i + 1) % SOURCE_COLOURS}">
        <span class="match-name">${srcDot(i + 1)}<span>${escapeHtml(f.name)}</span></span>
        <span class="match-bar" aria-hidden="true"><span style="width:${share.toFixed(1)}%"></span></span>
        <span class="match-count ${full ? 'ok' : 'warn'}">${full ? ICONS.check : ICONS.alert} ${f.matched} of ${stats.baseRowCount} base rows matched</span>
      </li>`;
    })
    .join('');

  statsPanel.innerHTML = `
    <p class="result-caption"><strong>${stats.totalRows} rows × ${stats.totalColumns} columns</strong>, joined on <code>${escapeHtml(keyColumn)}</code>. ${escapeHtml(joinLabel)}.</p>
    <ul class="match-list">${matchLines}</ul>
    ${warnings.length ? `<div class="warnings"><strong>Heads up:</strong><ul>${warnings.map((w) => `<li>${w}</li>`).join('')}</ul></div>` : ''}
  `;
}

function renderPreview(headers, allRows, sources) {
  const rows = filterRows(allRows, headers); // Look D's search box and gaps filter
  const count = (n) => `${n} ${n === 1 ? 'row' : 'rows'}`;
  el('table-count').textContent = rows.length === allRows.length
    ? count(allRows.length)
    : `${rows.length} of ${count(allRows.length)} shown. Downloads include every row.`;
  const shown = rows.slice(0, PREVIEW_ROW_LIMIT);
  // shortcut: column sources are re-derived here from the order mergeTables uses (base key and
  // columns, then each later table's non-key columns); the real build gets them from merge.js.
  const groups = sources
    .map((t, i) => ({ name: t.name, idx: i, span: i === 0 ? t.headers.length : t.headers.length - 1 }))
    .filter((g) => g.span > 0);
  const cols = groups.flatMap((g) => Array.from({ length: g.span }, (_, k) => ({ idx: g.idx, start: k === 0 })));
  const attrs = (i, extra = '') => {
    const classes = [i === 0 ? 'key-col' : '', cols[i]?.start ? 'group-start' : '', extra].filter(Boolean).join(' ');
    return `data-src="${(cols[i]?.idx ?? 0) % SOURCE_COLOURS}"${classes ? ` class="${classes}"` : ''}`;
  };
  const groupRow = groups
    .map((g) => `<th colspan="${g.span}" scope="colgroup" data-src="${g.idx % SOURCE_COLOURS}" class="group-start">${srcDot(g.idx)}<span>${escapeHtml(g.name)}</span></th>`)
    .join('');
  const thead = `<tr class="group-row">${groupRow}</tr><tr>${headers.map((h, i) => `<th scope="col" ${attrs(i)}>${escapeHtml(h)}</th>`).join('')}</tr>`;
  // an empty cell is marked, so a look can make gaps visible
  const cell = (row, h, i) => `<td ${attrs(i, (row[h] ?? '') === '' ? 'gap' : '')}>${escapeHtml(row[h] ?? '')}</td>`;
  const tbody = shown.length
    ? shown.map((row) => `<tr>${headers.map((h, i) => cell(row, h, i)).join('')}</tr>`).join('')
    : `<tr><td class="no-rows" colspan="${headers.length}">No rows match. Clear the search or the gaps filter to see them all.</td></tr>`;
  const more = rows.length > PREVIEW_ROW_LIMIT
    ? `<p class="preview-note">Showing first ${PREVIEW_ROW_LIMIT} of ${rows.length} rows. Download to get the full result.</p>`
    : '';
  // tabindex: keyboard users can focus the area and scroll it with the arrow keys
  previewWrap.innerHTML = `<div class="table-scroll" tabindex="0" role="region" aria-label="Merged table preview"><table class="preview-table"><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>${more}`;
}

// --- Examples and one-click fixes ---
function startExample() {
  tables = [];
  dropResult();
  clearMessage();
  FIXES.forEach((fix) => { el(fix.input).checked = false; }); // so an example always starts the same way
}

function loadExample(files, note) {
  startExample();
  try {
    addTables(files.map((f) => tableFromCsvString(f.name, f.csv)));
    showMessage(note, 'info');
  } catch (err) {
    showMessage(err.message);
  }
}

// A real .xlsx built in the browser and read exactly as a dropped file is, so the sheet tick list shows.
async function loadWorkbookExample() {
  startExample();
  try {
    await addFiles([staffWorkbookFile()]);
  } catch (err) {
    showMessage(err.message); // the workbook could not be built; reading errors are reported by addFiles
    return;
  }
  if (tables.length === 0) return; // addFiles has already said what went wrong
  showMessage('Loaded one made-up Excel workbook with 3 sheets. Untick a sheet to leave it out of the merge.', 'info');
}

// Look D: a fix from the Match check switches one matching option on. No file is changed.
function applyFix(fix) {
  el(fix.input).checked = true;
  resync();
  showMessage(`${fix.done} Nothing in your files is changed.`, 'info');
  el('check-heading').focus();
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

  mergeBtn.addEventListener('click', () => doMerge());
  optionsPanel.addEventListener('change', resync);
  initLookD({
    onFix: applyFix,
    onFilter: () => lastMerge && renderPreview(lastMerge.headers, lastMerge.rows, activeTables()),
  });
  clearBtn.addEventListener('click', () => {
    tables = [];
    lastMerge = null;
    resultSection.hidden = true;
    clearMessage();
    render();
  });

  exampleBtn.addEventListener('click', () => loadExample(SAMPLE_FILES,
    'Loaded 3 example files. Their rows are in different orders on purpose. Press Merge files to line them up by sample_id.'));
  el('example-staff-btn').addEventListener('click', () => loadExample(STAFF_FILES,
    'Loaded 3 made-up staff files. A few IDs are written differently on purpose, so you can watch the match check sort them out.'));
  el('example-book-btn').addEventListener('click', loadWorkbookExample);
  el('example-style-btn').addEventListener('click', () => loadExample(STYLE_FILES,
    'Loaded 3 made-up files kept by three people. Each wrote the same IDs a different way: A1, 1A and 1.'));

  el('dl-csv').addEventListener('click', () => lastMerge && downloadCSV(lastMerge.headers, lastMerge.rows));
  el('dl-tsv').addEventListener('click', () => lastMerge && downloadTSV(lastMerge.headers, lastMerge.rows));
  el('dl-xlsx').addEventListener('click', () => lastMerge && downloadXLSX(lastMerge.headers, lastMerge.rows));

  el('accepted-list').textContent = ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join('  ');
}

wireEvents();
render();
