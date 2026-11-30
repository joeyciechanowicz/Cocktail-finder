/**
 * "What can I make?" logic. Pure functions, shared by the website and the CLI.
 */
import type { IngredientGraph } from './ingredients.ts';
import type { IngredientLine } from './schema.ts';

/** The parts of an ingredient line matching needs. Full `IngredientLine`s satisfy it. */
export type MatchLine = Pick<IngredientLine, 'ids' | 'optional'>;

/** The parts of a cocktail matching needs. Full `Cocktail` records satisfy it, as do the slim client-side records. */
export interface Matchable {
  name: string;
  ingredients: readonly MatchLine[];
}

type LineOf<C extends Matchable> = C['ingredients'][number];

export interface MatchOptions {
  /** Treat staple ingredients (water, sugar, …) as owned. Defaults to true. */
  assumeStaples?: boolean;
}

/**
 * Every ingredient id the user effectively has, given what they said they own.
 * Expands each owned ingredient through the hierarchy, then adds anything that can be made from owned
 * ingredients (`madeFrom`), repeating until nothing new is added.
 */
export function coveredIngredients(owned: Iterable<string>, graph: IngredientGraph, options: MatchOptions = {}): Set<string> {
  const { assumeStaples = true } = options;
  const covered = new Set<string>();
  const add = (id: string) => {
    for (const r of graph.related(id)) covered.add(r);
  };
  for (const id of owned) add(id);
  if (assumeStaples) for (const id of graph.staples()) add(id);

  return addMakeable(covered, graph);
}

/** Adds everything that can be made (`madeFrom`) from what is already covered, until nothing changes. */
function addMakeable(covered: Set<string>, graph: IngredientGraph): Set<string> {
  const makeable = [...graph.byId.values()].filter((i) => i.madeFrom);
  let changed = true;
  while (changed) {
    changed = false;
    for (const i of makeable) {
      if (!covered.has(i.id) && i.madeFrom!.every((m) => covered.has(m))) {
        for (const r of graph.related(i.id)) covered.add(r);
        changed = true;
      }
    }
  }
  return covered;
}

export const lineSatisfied = (line: MatchLine, covered: ReadonlySet<string>): boolean =>
  line.optional === true || line.ids.some((id) => covered.has(id));

export interface CocktailMatch<C extends Matchable> {
  cocktail: C;
  missing: LineOf<C>[];
  /** Required lines the user has. */
  have: LineOf<C>[];
}

export function matchCocktail<C extends Matchable>(cocktail: C, covered: ReadonlySet<string>): CocktailMatch<C> {
  const missing: LineOf<C>[] = [];
  const have: LineOf<C>[] = [];
  for (const line of cocktail.ingredients) {
    if (!lineSatisfied(line, covered)) missing.push(line);
    else if (!line.optional) have.push(line);
  }
  return { cocktail, missing, have };
}

/**
 * Cocktails missing at most `maxMissing` ingredients, sorted by fewest missing, then most ingredients
 * used, then name.
 */
export function findCocktails<C extends Matchable>(
  cocktails: readonly C[],
  covered: ReadonlySet<string>,
  maxMissing = 2,
): CocktailMatch<C>[] {
  return cocktails
    .map((c) => matchCocktail(c, covered))
    .filter((m) => m.missing.length <= maxMissing)
    .sort((a, b) => a.missing.length - b.missing.length || b.have.length - a.have.length || a.cocktail.name.localeCompare(b.cocktail.name));
}

export interface Suggestion<C extends Matchable> {
  id: string;
  /** Cocktails that would become makeable by adding this ingredient alone. */
  unlocks: C[];
}

/** The single ingredients that would unlock the most new cocktails. */
export function suggestNextIngredients<C extends Matchable>(
  cocktails: readonly C[],
  owned: ReadonlySet<string>,
  graph: IngredientGraph,
  options: MatchOptions = {},
  limit = 3,
): Suggestion<C>[] {
  const covered = coveredIngredients(owned, graph, options);
  const candidates = new Map<string, C[]>();
  for (const c of cocktails) {
    const { missing } = matchCocktail(c, covered);
    if (missing.length !== 1) continue;
    for (const id of missing[0]!.ids) {
      const list = candidates.get(id) ?? [];
      list.push(c);
      candidates.set(id, list);
    }
  }
  // Re-check with the candidate actually added, because adding one ingredient can cover more than one line.
  // A suggested bottle is a specific thing you buy, so it only counts as itself and its ancestors: suggesting
  // generic "Rum" must not claim to unlock every White Rum and Dark Rum recipe at once.
  const suggestions: Suggestion<C>[] = [];
  for (const id of candidates.keys()) {
    const withIt = addMakeable(new Set([...covered, id, ...graph.ancestors(id)]), graph);
    const unlocks = cocktails.filter((c) => matchCocktail(c, covered).missing.length > 0 && matchCocktail(c, withIt).missing.length === 0);
    suggestions.push({ id, unlocks });
  }
  return suggestions.sort((a, b) => b.unlocks.length - a.unlocks.length || a.id.localeCompare(b.id)).slice(0, limit);
}
