// keys.js — guess which column each table should be matched on.
//
// Pure functions: they take tables and return column names; nothing is mutated.

const ID_LIKE = /(^|[^a-z])id($|[^a-z])|sample|genome|accession|key/i;

/**
 * Rank every column of the given tables: most widely shared first; ties go to
 * ID-looking names, then to the order the columns were first seen. Ranking by
 * how many tables share a column (not "shared by all") keeps one unrelated
 * table from hiding the ID column the others have in common.
 * @param {Array<{headers:string[]}>} tables
 * @returns {string[]} column names, best match candidate first
 */
export function rankColumns(tables) {
  const counts = new Map();
  for (const table of tables) {
    for (const header of table.headers) counts.set(header, (counts.get(header) || 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a, countA], [b, countB]) => countB - countA || ID_LIKE.test(b) - ID_LIKE.test(a))
    .map(([header]) => header);
}

/**
 * The best-ranked column this table has, or its first column when it has none.
 * @param {{headers:string[]}} table
 * @param {string[]} ranked result of rankColumns
 * @returns {string}
 */
export function defaultKey(table, ranked) {
  return ranked.find((header) => table.headers.includes(header)) ?? table.headers[0];
}
