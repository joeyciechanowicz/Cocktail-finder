import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compact, fold, foldKeepLength, slugify } from '../../src/lib/normalize.ts';

test('slugify', () => {
  assert.equal(slugify('Corpse Reviver #2'), 'corpse-reviver-2');
  assert.equal(slugify("Dark ‘n' stormy"), 'dark-n-stormy');
  assert.equal(slugify('VE.N.TO'), 've-n-to');
  assert.equal(slugify('Vieux Carrè'), 'vieux-carre');
  assert.equal(slugify("Planter's Punch"), 'planters-punch');
});

test('fold treats precomposed and combining accents the same', () => {
  const precomposed = 'Crème de Cassis';
  const combining = 'Crème de Cassis';
  assert.notEqual(precomposed, combining);
  assert.equal(fold(precomposed), fold(combining));
  assert.equal(compact('Crème de Cassis'), 'cremedecassis');
});

test('foldKeepLength preserves indices', () => {
  for (const s of ['Crème de Mûre', 'Kahlúa', 'Bénédictine', "Bee's Knees"])
    assert.equal(foldKeepLength(s).length, s.normalize('NFC').length);
});
