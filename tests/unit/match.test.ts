import assert from 'node:assert/strict';
import { test } from 'node:test';
import { IngredientGraph } from '../../src/lib/ingredients.ts';
import { coveredIngredients, findCocktails, matchCocktail, suggestNextIngredients } from '../../src/lib/match.ts';
import type { Cocktail, Ingredient, IngredientLine } from '../../src/lib/schema.ts';

const ingredients: Ingredient[] = [
  { id: 'rum', name: 'Rum', group: 'spirit' },
  { id: 'white-rum', name: 'White Rum', group: 'spirit', parent: 'rum' },
  { id: 'dark-rum', name: 'Dark Rum', group: 'spirit', parent: 'rum' },
  { id: 'jamaican-dark-rum', name: 'Jamaican Dark Rum', group: 'spirit', parent: 'dark-rum' },
  { id: 'cognac', name: 'Cognac', group: 'spirit', parent: 'brandy' },
  { id: 'brandy', name: 'Brandy', group: 'spirit' },
  { id: 'lime', name: 'Lime', group: 'fruit' },
  { id: 'lime-juice', name: 'Lime Juice', group: 'juice', madeFrom: ['lime'] },
  { id: 'sugar', name: 'Sugar', group: 'pantry', staple: true },
  { id: 'water', name: 'Water', group: 'pantry', staple: true },
  { id: 'simple-syrup', name: 'Simple Syrup', group: 'syrup', madeFrom: ['sugar', 'water'] },
  { id: 'mint', name: 'Mint', group: 'herb' },
  { id: 'soda-water', name: 'Soda Water', group: 'mixer' },
  { id: 'cola', name: 'Cola', group: 'mixer' },
  { id: 'ginger-beer', name: 'Ginger Beer', group: 'mixer' },
];
const graph = new IngredientGraph(ingredients);

const line = (ids: string[], extra: Partial<IngredientLine> = {}): IngredientLine => ({
  ids,
  label: ids.join(' or '),
  quantity: 1,
  unit: 'ml',
  ...extra,
});
const cocktail = (slug: string, lines: IngredientLine[]): Cocktail => ({
  slug,
  name: slug,
  category: 'Other',
  method: 'Mix.',
  ingredients: lines,
  source: { name: 'test' },
});

const daiquiri = cocktail('daiquiri', [line(['white-rum']), line(['lime-juice']), line(['simple-syrup'])]);
const hemingway = cocktail('generic-rum', [line(['rum']), line(['lime-juice'])]);
const stormy = cocktail('dark-n-stormy', [line(['dark-rum']), line(['ginger-beer'])]);
const cubaLibre = cocktail('cuba-libre', [line(['white-rum']), line(['cola']), line(['lime-juice'])]);
const mojito = cocktail('mojito', [line(['white-rum']), line(['lime-juice']), line(['mint']), line(['soda-water'], { optional: true })]);
const sidecar = cocktail('sidecar', [line(['cognac', 'brandy']), line(['lime-juice'])]);
const all = [daiquiri, hemingway, stormy, cubaLibre, mojito, sidecar];

const canMake = (owned: string[], options = {}) =>
  findCocktails(all, coveredIngredients(owned, graph, options), 0)
    .map((m) => m.cocktail.slug)
    .sort();

test('generic ingredient covers specific recipes (have Rum → White and Dark Rum recipes)', () => {
  assert.deepEqual(canMake(['rum', 'lime', 'ginger-beer']), ['daiquiri', 'dark-n-stormy', 'generic-rum']);
});

test('specific ingredient covers generic recipes but not siblings (have White Rum → not Dark Rum)', () => {
  assert.deepEqual(canMake(['white-rum', 'lime', 'ginger-beer']), ['daiquiri', 'generic-rum']);
});

test('covers through more than one level', () => {
  assert.deepEqual(canMake(['jamaican-dark-rum', 'ginger-beer']), ['dark-n-stormy']);
  assert.deepEqual(canMake(['rum', 'ginger-beer']).includes('dark-n-stormy'), true);
});

test('madeFrom: limes give lime juice; staples give simple syrup', () => {
  const covered = coveredIngredients(['lime'], graph);
  assert.ok(covered.has('lime-juice'));
  assert.ok(covered.has('simple-syrup'));
  assert.ok(!coveredIngredients(['lime'], graph, { assumeStaples: false }).has('simple-syrup'));
  // Lime juice does not give you limes.
  assert.ok(!coveredIngredients(['lime-juice'], graph).has('lime'));
});

test('optional lines never count as missing', () => {
  const m = matchCocktail(mojito, coveredIngredients(['white-rum', 'lime', 'mint'], graph));
  assert.equal(m.missing.length, 0);
  assert.equal(m.have.length, 3);
});

test('alternatives: any one id satisfies the line', () => {
  assert.ok(canMake(['brandy', 'lime']).includes('sidecar'));
  assert.ok(canMake(['cognac', 'lime']).includes('sidecar'));
});

test('findCocktails sorts by fewest missing then most used', () => {
  const results = findCocktails(all, coveredIngredients(['white-rum', 'lime'], graph), 1).map((m) => [m.cocktail.slug, m.missing.length]);
  assert.deepEqual(results.slice(0, 2), [
    ['daiquiri', 0],
    ['generic-rum', 0],
  ]);
  assert.ok(results.some(([slug, n]) => slug === 'cuba-libre' && n === 1));
});

test('suggestNextIngredients ranks by cocktails unlocked', () => {
  const [top] = suggestNextIngredients(all, new Set(['lime']), graph);
  assert.equal(top!.id, 'white-rum');
  assert.deepEqual(top!.unlocks.map((c) => c.slug).sort(), ['daiquiri', 'generic-rum']);
});
