// look-d.js: what the "Ink and data" look adds to the page. The theme switch, the step
// tracker, the opening demo, the join map, the Match check and the merged-table filters.
// shortcut: the Match check is a small pairwise classifier that tries one cause at a time, so an
// ID that needs two fixes at once is listed as unmatched; upgrade to a combined pass when that bites.

import { normalizeKey } from './merge.js';
import { ICONS, SOURCE_COLOURS, escapeHtml, srcDot } from './dom.js';

const THEME_KEY = 'dm-theme';
const EXAMPLE_PAIRS = 2;         // pairs written out per cause before "and N more"
const TYPO_PAIR_LIMIT = 250000;  // above this many comparisons the typo pass is skipped
const STEP = { add: 0, match: 1, merge: 2, download: 3 };

// A fix switches one matching option on. `input` is that option's checkbox in the page.
export const FIXES = [
  { flag: 'caseInsensitive', input: 'opt-case', what: 'upper or lower case', button: 'Ignore case', done: 'Upper and lower case now count as the same.' },
  { flag: 'ignoreZeros', input: 'opt-zeros', what: 'leading zeros', button: 'Ignore leading zeros', done: 'Leading zeros are now ignored, so 007 matches 7.' },
  { flag: 'ignorePunct', input: 'opt-punct', what: 'dashes, dots or spaces', button: 'Ignore dashes, dots and spaces', done: 'Dashes, dots and spaces inside IDs are now ignored.' },
  { flag: 'letterOrder', input: 'opt-letters', what: 'where the letter sits', button: 'Ignore where the letter sits', done: 'A letter before or after the number now counts as the same, so 1A matches A1.' },
  { flag: 'digitsOnly', input: 'opt-digits', what: 'letters around the number', button: 'Compare the numbers only', done: 'Only the numbers in each ID are compared now, so A1 matches 1.' },
];
const MIN_TYPO_LENGTH = 4; // shorter IDs (12 and 13) differ by one character all the time

const el = (id) => document.getElementById(id);
const without = (list, gone) => {
  const drop = new Set(gone); // a Set, so 40k-row files stay fast
  return list.filter((k) => !drop.has(k));
};
let everyRowFound = false; // set by renderCheck, read by syncSteps

// True when two IDs are one slip apart: one character different, or one missing.
function oneEditApart(a, b) {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i += 1;
  return short.slice(short.length === long.length ? i + 1 : i) === long.slice(i + 1);
}

// The IDs a file holds more than once, as the current rules read them.
function repeatedIds(table, norm) {
  const seen = new Set();
  const again = table.rows.map((r) => String(r[table.keyColumn] ?? '')).filter((id) => {
    const key = norm(id);
    if (key === '') return false;
    const repeat = seen.has(key);
    seen.add(key);
    return repeat;
  });
  return [...new Set(again)];
}

/**
 * Compare one file's IDs with the first file's, and sort what did not match by cause.
 * @returns {{matched:number, total:number, causes:Array, typos:Array, spare:string[], waiting:string[], repeats:string[]}}
 */
export function diagnose(base, table, opts) {
  const norm = (v, o = opts) => normalizeKey(v, o);
  const idsOf = (t) => [...new Set(t.rows.map((r) => String(r[t.keyColumn] ?? '')))].filter((k) => norm(k) !== '');
  const baseIds = idsOf(base);
  const tableIds = idsOf(table);
  const inTable = new Set(tableIds.map((k) => norm(k)));
  const inBase = new Set(baseIds.map((k) => norm(k)));
  let spare = tableIds.filter((k) => !inBase.has(norm(k)));    // in this file, no partner in the first
  let waiting = baseIds.filter((k) => !inTable.has(norm(k)));  // in the first file, no partner here
  // a looser rule is unsafe when it makes two IDs of one file, different today, look the same
  const blurs = (ids, loose) => new Set(ids.map((k) => norm(k, loose))).size < new Set(ids.map((k) => norm(k))).size;

  const causes = [];
  FIXES.forEach((fix, index) => {
    if (opts[fix.flag]) return;
    const loose = { ...opts, [fix.flag]: true };
    if (blurs(baseIds, loose) || blurs(tableIds, loose)) return;
    const partner = new Map(waiting.map((k) => [norm(k, loose), k]));
    const pairs = spare.filter((k) => partner.has(norm(k, loose))).map((k) => [k, partner.get(norm(k, loose))]);
    if (pairs.length === 0) return;
    causes.push({ fix: index, text: `differ only by ${fix.what}`, pairs });
    spare = without(spare, pairs.map((p) => p[0]));
    waiting = without(waiting, pairs.map((p) => p[1]));
  });

  const typos = [];
  if (spare.length * waiting.length <= TYPO_PAIR_LIMIT) {
    let free = waiting;
    spare.forEach((k) => {
      const longEnough = (w) => Math.min(norm(k).length, norm(w).length) >= MIN_TYPO_LENGTH;
      const hit = free.find((w) => longEnough(w) && oneEditApart(norm(k), norm(w)));
      if (!hit) return;
      typos.push([k, hit]);
      free = without(free, [hit]);
    });
  }
  const matched = base.rows.filter((r) => inTable.has(norm(r[base.keyColumn]))).length;
  return {
    matched, total: base.rows.length, causes, typos,
    spare: without(spare, typos.map((p) => p[0])),
    waiting: without(waiting, typos.map((p) => p[1])),
    repeats: repeatedIds(table, norm),
  };
}

// --- Wording ---
const idHtml = (id) => `<span class="id">${escapeHtml(id)}</span>`;
const pairHtml = ([a, b]) => `${idHtml(a)} and ${idHtml(b)}`;

// Marks the character where two near-identical IDs part ways, so a typo is easy to spot.
function typoHtml([a, b]) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  const mark = (s, other) => (s.length >= other.length
    ? `${escapeHtml(s.slice(0, i))}<mark>${escapeHtml(s[i] ?? '')}</mark>${escapeHtml(s.slice(i + 1))}`
    : escapeHtml(s));
  return `<span class="id">${mark(a, b)}</span> and <span class="id">${mark(b, a)}</span>`;
}

function listHtml(items, show, joiner) {
  const shown = items.slice(0, EXAMPLE_PAIRS).map(show).join(joiner);
  return items.length > EXAMPLE_PAIRS ? `${shown}${joiner}and ${items.length - EXAMPLE_PAIRS} more` : shown;
}

const checkItem = (count, what, examples, action) => `<li>
    <span class="check-what"><strong>${count}</strong> ${what}</span>
    <span class="check-eg">${examples}</span>
    ${action}
  </li>`;
const note = (text) => `<span class="check-note">${text}</span>`;

function fileCheckHtml(base, table, r, idx) {
  const first = escapeHtml(base.name);
  const items = r.causes.map((c) => checkItem(c.pairs.length, c.text, listHtml(c.pairs, pairHtml, '; '),
    `<button class="btn" type="button" data-fix="${c.fix}">${FIXES[c.fix].button}</button>`));
  if (r.typos.length) {
    items.push(checkItem(r.typos.length, r.typos.length === 1 ? 'looks like a typo' : 'look like typos',
      listHtml(r.typos, typoHtml, '; '), note('Correct it in the file, then add the file again.')));
  }
  if (r.spare.length) {
    items.push(checkItem(r.spare.length, `${r.spare.length === 1 ? 'is' : 'are'} not in ${first} at all`,
      listHtml(r.spare, idHtml, ', '), note('Left out, unless you keep all rows from all files.')));
  }
  if (r.waiting.length) {
    items.push(checkItem(r.waiting.length, `in ${first} ${r.waiting.length === 1 ? 'has' : 'have'} no row in this file`,
      listHtml(r.waiting, idHtml, ', '), note('Their cells from this file stay blank.')));
  }
  if (r.repeats.length) {
    items.push(checkItem(r.repeats.length, `${r.repeats.length === 1 ? 'ID appears' : 'IDs appear'} more than once in this file`,
      listHtml(r.repeats, idHtml, ', '), note('Only the first row of each is used.')));
  }
  if (items.length === 0) return '';
  return `<section class="check-file" data-src="${idx % SOURCE_COLOURS}">
      <h4 class="check-title">${srcDot(idx)}<span>${escapeHtml(table.name)}</span></h4>
      <ul class="check-list">${items.join('')}</ul>
    </section>`;
}

function joinMapHtml(base, others, results) {
  const links = others.map((t, i) => {
    const r = results[i];
    const full = r.matched === r.total;
    return `<li data-src="${(i + 1) % SOURCE_COLOURS}">
        <span class="match-name">${srcDot(i + 1)}<span>${escapeHtml(t.name)}</span></span>
        <span class="match-bar" aria-hidden="true"><span data-share="${r.total ? (r.matched / r.total) * 100 : 0}"></span></span>
        <span class="match-count ${full ? 'ok' : 'warn'}">${full ? ICONS.check : ICONS.alert} ${r.matched} of ${r.total} rows matched</span>
      </li>`;
  }).join('');
  const rows = `${base.rows.length} ${base.rows.length === 1 ? 'row' : 'rows'}`;
  return `<p class="map-base" data-src="0">${srcDot(0)}<span>${escapeHtml(base.name)}</span>
      <span class="map-meta">first file, ${rows}, matched on <code>${escapeHtml(base.keyColumn)}</code></span></p>
    <ul class="match-list map-links">${links}</ul>`;
}

/** Draw the join map and the Match check for the tables taking part in the merge. */
export function renderCheck(sources, opts) {
  const stage = el('check-stage');
  stage.hidden = sources.length < 2;
  everyRowFound = false;
  if (stage.hidden) return;
  const [base, ...others] = sources;
  const results = others.map((t) => diagnose(base, t, opts));
  everyRowFound = results.every((r) => r.matched === r.total);

  const map = el('join-map');
  map.innerHTML = joinMapHtml(base, others, results);
  // widths are set from script, so the real app can forbid inline styles
  map.querySelectorAll('[data-share]').forEach((bar) => { bar.style.width = `${bar.dataset.share}%`; });

  const files = others.map((t, i) => fileCheckHtml(base, t, results[i], i + 1)).join('');
  el('match-check').innerHTML = files
    ? `<h3 class="check-lead">Worth a look before you merge</h3>${files}`
    : `<p class="check-clear ok">${ICONS.check} Every ID found its partner. Nothing to fix.</p>`;
}

/** Show where the user is: Add, Match (something to check), Merge (all found) or Download. */
export function syncSteps(state, canMerge) {
  let current = STEP.add;
  if (state === 'merged') current = STEP.download;
  else if (canMerge) current = everyRowFound ? STEP.merge : STEP.match;
  document.querySelectorAll('.steps li').forEach((li, i) => {
    li.classList.toggle('is-done', i < current);
    li.classList.toggle('is-current', i === current);
    if (i === current) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
  });
}

/** Rows left after the search box and the "only rows with gaps" filter. */
export function filterRows(rows, headers) {
  const query = el('table-search').value.trim().toLowerCase();
  const gapsOnly = el('table-gaps').checked;
  if (!query && !gapsOnly) return rows;
  return rows.filter((row) => {
    const cells = headers.map((h) => String(row[h] ?? ''));
    if (gapsOnly && !cells.includes('')) return false;
    return !query || cells.some((c) => c.toLowerCase().includes(query));
  });
}

function initTheme() {
  const root = document.documentElement;
  const button = el('theme-btn');
  const label = () => button.setAttribute('aria-label', root.dataset.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  button.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    label();
    try {
      localStorage.setItem(THEME_KEY, root.dataset.theme);
    } catch (err) {
      // storage is blocked (private window): the choice lasts for this visit only
    }
  });
  label();
}

const HOLD_MS = { side: 3600, matched: 5000 }; // how long each view of the opening demo stays up

/**
 * The opening demo plays by itself, on one timer that nobody sees. The timer runs only while
 * the demo is playing, on screen and in a tab that is showing, so it never ticks for nobody.
 */
function initDemo() {
  const demo = el('demo');
  const button = el('demo-toggle');
  // with motion switched off nothing plays: the picture stays still and the button steps it by hand
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let timer = 0;
  let inView = false;
  const schedule = () => {
    clearTimeout(timer);
    if (still || demo.hasAttribute('data-paused') || !inView || document.hidden) return;
    timer = setTimeout(flip, HOLD_MS[demo.dataset.view]);
  };
  const flip = () => {
    demo.dataset.view = demo.dataset.view === 'side' ? 'matched' : 'side';
    schedule();
  };
  const setPaused = (paused) => {
    demo.toggleAttribute('data-paused', paused);
    button.setAttribute('aria-label', still ? 'Show the other view' : paused ? 'Play the animation' : 'Pause the animation');
    schedule();
  };
  button.addEventListener('click', () => (still ? flip() : setPaused(!demo.hasAttribute('data-paused'))));
  if (still) setPaused(true);
  // out of sight (scrolled past, or hidden once files are loaded) or in a background tab, the clock stops
  new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    schedule();
  }).observe(demo);
  document.addEventListener('visibilitychange', schedule);
}

/** Wire up Look D. `onFix(fix)` applies a Match check fix; `onFilter()` redraws the table. */
export function initLookD({ onFix, onFilter }) {
  initTheme();
  initDemo();
  el('match-check').addEventListener('click', (e) => {
    const button = e.target.closest('[data-fix]');
    if (button) onFix(FIXES[Number(button.dataset.fix)]);
  });
  el('table-search').addEventListener('input', onFilter);
  el('table-gaps').addEventListener('change', onFilter);
}
