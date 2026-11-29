import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lintName, toTitleCase } from '../../src/lib/names.ts';

test('toTitleCase', () => {
  assert.equal(toTitleCase('KIR'), 'Kir');
  assert.equal(toTitleCase('Lemon drop Martini'), 'Lemon Drop Martini');
  assert.equal(toTitleCase("Dark 'n' stormy"), "Dark 'n' Stormy");
  assert.equal(toTitleCase('Sex on the Beach'), 'Sex on the Beach');
  assert.equal(toTitleCase('crème de cassis'), 'Crème de Cassis');
  assert.equal(toTitleCase('VE.N.TO'), 'VE.N.TO');
  assert.equal(toTitleCase('The Last Word'), 'The Last Word');
  assert.equal(toTitleCase('mai-tai'), 'Mai-Tai');
  assert.equal(toTitleCase('Corpse Reviver #2'), 'Corpse Reviver #2');
});

test('lintName', () => {
  assert.deepEqual(lintName('Negroni'), []);
  assert.ok(lintName("Dark ‘n' Stormy").some((i) => i.level === 'error'));
  assert.ok(lintName('Gin  Fizz').some((i) => i.level === 'error'));
  assert.ok(lintName('Crème de Cassis').some((i) => i.level === 'error'));
  assert.deepEqual(
    lintName('Last word').map((i) => i.level),
    ['warning'],
  );
});
