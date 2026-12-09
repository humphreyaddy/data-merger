// Checks for guessing which column each table is matched on.
// Run from the repo root:  node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { rankColumns, defaultKey } from '../js/keys.js';

const keysFor = (tables) => {
  const ranked = rankColumns(tables);
  return tables.map((t) => defaultKey(t, ranked));
};

test('picks the ID-looking column that every table shares', () => {
  const tables = [{ headers: ['region', 'sample_id'] }, { headers: ['sample_id', 'serotype'] }];

  assert.deepEqual(keysFor(tables), ['sample_id', 'sample_id']);
});

test('an unrelated sheet does not derail the tables that do share an ID', () => {
  const tables = [
    { headers: ['name', 'sample_id'] },
    { headers: ['comment'] },
    { headers: ['serotype', 'sample_id'] },
  ];

  assert.deepEqual(keysFor(tables), ['sample_id', 'comment', 'sample_id']);
});

test('when two columns are equally shared, every table gets the same one', () => {
  const plain = [{ headers: ['a', 'b'] }, { headers: ['b', 'a'] }];
  const withId = [{ headers: ['region', 'sample_id'] }, { headers: ['sample_id', 'region'] }];

  assert.deepEqual(keysFor(plain), ['a', 'a']);
  assert.deepEqual(keysFor(withId), ['sample_id', 'sample_id']);
});

test('a table on its own prefers its ID-looking column', () => {
  assert.deepEqual(keysFor([{ headers: ['name', 'sample_id'] }]), ['sample_id']);
});

test('a table sharing nothing with the ranked columns falls back to its first column', () => {
  const ranked = rankColumns([{ headers: ['sample_id'] }]);

  assert.equal(defaultKey({ headers: ['comment', 'author'] }, ranked), 'comment');
});
