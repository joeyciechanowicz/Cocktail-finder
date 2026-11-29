import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatAmount, formatLine, formatNumber } from '../../src/lib/format.ts';
import type { IngredientLine } from '../../src/lib/schema.ts';

const line = (partial: Partial<IngredientLine>): IngredientLine => ({ ids: ['x'], label: 'Gin', quantity: 30, unit: 'ml', ...partial });

test('formatNumber uses vulgar fractions except for ml', () => {
  assert.equal(formatNumber(0.5, 'bar-spoon'), '½');
  assert.equal(formatNumber(0.25, 'bar-spoon'), '¼');
  assert.equal(formatNumber(1.5, 'teaspoon'), '1½');
  assert.equal(formatNumber(22.5, 'ml'), '22.5');
  assert.equal(formatNumber(0.3, 'teaspoon'), '0.3');
});

test('formatAmount', () => {
  assert.deepEqual(formatAmount(line({})), { amount: '30 ml', note: undefined });
  assert.equal(formatAmount(line({ quantity: 1, unit: 'dash' })).amount, '1 dash');
  assert.equal(formatAmount(line({ quantity: 2, unit: 'dash' })).amount, '2 dashes');
  assert.equal(formatAmount(line({ quantity: { min: 6, max: 8 }, unit: 'piece' })).amount, '6–8');
  assert.equal(formatAmount(line({ quantity: 0.5, unit: 'bar-spoon' })).amount, '½ bar spoon');
  assert.equal(formatAmount(line({ quantity: null, unit: 'top-up' })).amount, 'Top up');
  assert.equal(formatAmount(line({ quantity: null, unit: 'pinch', note: 'to taste' })).amount, 'A pinch');
  assert.deepEqual(formatAmount(line({ quantity: null, unit: 'drop', note: 'a few' })), { amount: 'A few drops', note: undefined });
  assert.deepEqual(formatAmount(line({ quantity: null, unit: 'dash', note: 'a few' })), { amount: 'A few dashes', note: undefined });
});

test('formatLine', () => {
  assert.equal(formatLine(line({})), '30 ml Gin');
  assert.equal(
    formatLine(line({ label: 'Egg White', quantity: null, unit: 'drop', note: 'a few', optional: true })),
    'A few drops Egg White (optional)',
  );
  assert.equal(
    formatLine(line({ label: 'Lime', quantity: 1, unit: 'piece', note: 'cut into small wedges' })),
    '1 Lime (cut into small wedges)',
  );
});
