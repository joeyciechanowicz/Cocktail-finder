/**
 * Build-time access to the curated dataset in data/. Records are validated again here with the
 * same schema the CLI uses, so an invalid record fails the site build rather than shipping.
 */

import rawIngredients from '../../data/ingredients.json';
import { IngredientGraph } from '../lib/ingredients.ts';
import { type Cocktail, CocktailSchema, type Ingredient, IngredientCatalogueSchema } from '../lib/schema.ts';

const modules = import.meta.glob<{ default: unknown }>('../../data/cocktails/*.json', { eager: true });

function parseCocktail(path: string, raw: unknown): Cocktail {
  const result = CocktailSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
    throw new Error(`Invalid cocktail record ${path}: ${details}. Run \`npm run validate\`.`);
  }
  return result.data;
}

/** Locale-aware A–Z ordering ("Piña Colada" sorts with the Ps). */
export const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

export const ingredients: readonly Ingredient[] = IngredientCatalogueSchema.parse(rawIngredients);

export const cocktails: readonly Cocktail[] = Object.entries(modules)
  .map(([path, mod]) => parseCocktail(path, mod.default))
  .sort((a, b) => collator.compare(a.name, b.name));

export const graph = new IngredientGraph(ingredients);

const bySlug = new Map(cocktails.map((c) => [c.slug, c]));

export function getCocktail(slug: string): Cocktail | undefined {
  return bySlug.get(slug);
}

export function ingredientName(id: string): string {
  return graph.get(id)?.name ?? id;
}
