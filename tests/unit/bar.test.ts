import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barFromParams, barFromStorage, barToParams, barToStorage, cleanIds } from '../../src/lib/bar.ts';

const known = new Set(['gin', 'lemon-juice', 'cointreau']);
const isKnown = (id: string) => known.has(id);

test('cleanIds keeps known, unique, well-formed ids in order', () => {
  assert.deepEqual(cleanIds(['gin', ' Lemon-Juice ', 'gin', 'nope', '<script>', ''], isKnown), ['gin', 'lemon-juice']);
});

test('barFromParams', () => {
  assert.equal(barFromParams(new URLSearchParams('q=x'), isKnown), null);
  assert.deepEqual(barFromParams(new URLSearchParams('have=gin,cointreau,bogus'), isKnown), {
    have: ['gin', 'cointreau'],
    assumeStaples: true,
  });
  assert.deepEqual(barFromParams(new URLSearchParams('staples=0'), isKnown), { have: [], assumeStaples: false });
});

test('barToParams omits defaults and keeps other params', () => {
  assert.equal(
    barToParams({ have: ['gin', 'lemon-juice'], assumeStaples: true }, new URLSearchParams('x=1')).toString(),
    'x=1&have=gin%2Clemon-juice',
  );
  assert.equal(barToParams({ have: [], assumeStaples: false }, new URLSearchParams('have=gin')).toString(), 'staples=0');
  assert.equal(barToParams({ have: [], assumeStaples: true }, new URLSearchParams('have=gin&staples=0')).toString(), '');
});

test('storage round-trip and malformed input', () => {
  const bar = { have: ['gin'], assumeStaples: false };
  assert.deepEqual(barFromStorage(barToStorage(bar), isKnown), bar);
  assert.equal(barFromStorage('{oops', isKnown), null);
  assert.equal(barFromStorage(null, isKnown), null);
  assert.deepEqual(barFromStorage('{"have":"gin"}', isKnown), { have: [], assumeStaples: true });
});
