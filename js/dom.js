// dom.js: small HTML helpers shared by app.js and look-d.js.

export const SOURCE_COLOURS = 6; // the stylesheets define this many source colours, then they repeat

// Icons are drawn in one stroke style, so nothing depends on emoji fonts.
const svg = (paths) => `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true">${paths}</svg>`;
export const ICONS = {
  check: svg('<path d="M4.5 10.5l3.5 3.5 7.5-8"/>'),
  alert: svg('<path d="M10 3.5l7 12.5H3z"/><path d="M10 8.5v3.5M10 14.4v.2"/>'),
  close: svg('<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>'),
};

// Marker for the idx-th table taking part in the merge: a colour (repeats) and a letter.
export const srcDot = (idx) =>
  `<span class="src-dot" data-letter="${String.fromCharCode(97 + (idx % 26))}" aria-hidden="true"></span>`;

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}
