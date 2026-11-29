import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editDistance, fuzzySearch, Tier } from '../../src/lib/fuzzy.ts';

const items = [
  { id: 'lime', name: 'Lime', weight: 2 },
  { id: 'lime-juice', name: 'Lime Juice', aliases: ['Fresh Lime Juice'], weight: 30 },
  { id: 'limoncello', name: 'Limoncello', weight: 0 },
  { id: 'cointreau', name: 'Cointreau', weight: 8 },
  { id: 'creme-de-cassis', name: 'Crème de Cassis', weight: 2 },
  { id: 'angostura-bitters', name: 'Angostura Bitters', weight: 10 },
  { id: 'whisky', name: 'Whisky', aliases: ['Whiskey'], weight: 1 },
  { id: 'gin', name: 'Gin', weight: 25 },
  { id: 'coffee-liqueur', name: 'Coffee Liqueur', aliases: ['Kahlúa'], weight: 3 },
];
const ids = (q: string, opts = {}) => fuzzySearch(q, items, opts).map((m) => m.item.id);

test('prefix matches rank first, ties broken by popularity', () => {
  assert.deepEqual(ids('lim').slice(0, 3), ['lime-juice', 'lime', 'limoncello']);
  assert.equal(fuzzySearch('lime', items)[0]!.tier, Tier.Exact);
});

test('word prefixes and multi-word queries', () => {
  assert.equal(ids('juice')[0], 'lime-juice');
  assert.equal(ids('cre cass')[0], 'creme-de-cassis');
  assert.equal(ids('bitters')[0], 'angostura-bitters');
});

test('diacritics are ignored', () => {
  assert.equal(ids('creme de cassis')[0], 'creme-de-cassis');
  assert.equal(ids('kahlua')[0], 'coffee-liqueur');
});

test('subsequence and typos', () => {
  assert.equal(ids('cntru')[0], 'cointreau');
  assert.equal(ids('angustora')[0], 'angostura-bitters');
  assert.equal(ids('whiskey')[0], 'whisky');
  assert.equal(ids('cointeau')[0], 'cointreau');
});

test('short queries are not typo-matched', () => {
  assert.deepEqual(ids('gni'), []);
  assert.deepEqual(ids('xyz'), []);
});

test('exclude and limit', () => {
  assert.ok(!ids('lim', { exclude: new Set(['lime-juice']) }).includes('lime-juice'));
  assert.equal(ids('l', { limit: 2 }).length, 2);
});

test('ranges point at the matched text', () => {
  const [m] = fuzzySearch('juice', items);
  assert.equal(m!.matched.slice(...m!.ranges[0]!), 'Juice');
});

test('editDistance', () => {
  assert.equal(editDistance('whisky', 'whiskey'), 1);
  assert.equal(editDistance('ab', 'ba'), 1);
  assert.equal(editDistance('kitten', 'sitting'), 3);
  assert.equal(editDistance('aaaa', 'bbbbbbbb', 1), 2);
});
