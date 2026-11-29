import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupByLetter, initialLetter, OTHER, searchText } from '../../src/lib/browse.ts';

test('initialLetter folds accents and punctuation', () => {
  assert.equal(initialLetter('Piña Colada'), 'P');
  assert.equal(initialLetter('VE.N.TO'), 'V');
  assert.equal(initialLetter('Émile'), 'E');
  assert.equal(initialLetter('French 75'), 'F');
  assert.equal(initialLetter('75 Club'), OTHER);
});

test('groupByLetter includes every letter, in order', () => {
  const groups = groupByLetter(['Negroni', 'Aviation', 'Alexander', '1 Up'], (s) => s);
  assert.deepEqual([...groups.keys()].slice(0, 3), ['A', 'B', 'C']);
  assert.equal(groups.size, 27);
  assert.deepEqual(groups.get('A'), ['Aviation', 'Alexander']);
  assert.deepEqual(groups.get('Q'), []);
  assert.deepEqual(groups.get(OTHER), ['1 Up']);
});

test('searchText folds name and aliases', () => {
  assert.equal(searchText('Piña Colada', ['Pina Colada']), 'pina colada | pina colada');
});
