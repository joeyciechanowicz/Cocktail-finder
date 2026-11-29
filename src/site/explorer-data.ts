/**
 * The slim dataset embedded in the explorer page as JSON: only what matching, search and result cards need
 * (no methods, garnishes or sources), so the page stays small and no runtime fetch is needed.
 */
import type { Category, Ingredient, IngredientGroup } from '../lib/schema.ts';
import { cocktails, ingredients } from './data.ts';
import { CATEGORY_KEYS } from './labels.ts';

export interface ExplorerIngredient extends Omit<Ingredient, 'description'> {
  /** Number of cocktails that use it; ranks search results. */
  weight: number;
}

export interface ExplorerLine {
  ids: string[];
  label: string;
  optional?: boolean;
}

export interface ExplorerCocktail {
  slug: string;
  name: string;
  category: string;
  ingredients: ExplorerLine[];
}

export interface ExplorerData {
  ingredients: ExplorerIngredient[];
  cocktails: ExplorerCocktail[];
}

export function explorerData(): ExplorerData {
  const usage = new Map<string, number>();
  for (const c of cocktails) for (const id of new Set(c.ingredients.flatMap((l) => l.ids))) usage.set(id, (usage.get(id) ?? 0) + 1);
  return {
    ingredients: ingredients.map(({ description: _description, ...i }) => ({ ...i, weight: usage.get(i.id) ?? 0 })),
    cocktails: cocktails.map((c) => ({
      slug: c.slug,
      name: c.name,
      category: CATEGORY_KEYS[c.category as Category],
      ingredients: c.ingredients.map((l) => ({ ids: l.ids, label: l.label, ...(l.optional ? { optional: true } : {}) })),
    })),
  };
}

export const GROUP_LABELS: Record<IngredientGroup, string> = {
  spirit: 'Spirits',
  liqueur: 'Liqueurs',
  aperitif: 'Aperitifs & amari',
  wine: 'Wine & sparkling',
  'fortified-wine': 'Fortified wine',
  bitters: 'Bitters',
  juice: 'Juices',
  fruit: 'Fresh fruit',
  syrup: 'Syrups',
  mixer: 'Mixers',
  dairy: 'Dairy',
  egg: 'Eggs',
  herb: 'Herbs',
  spice: 'Spices & seasoning',
  pantry: 'Pantry',
  other: 'Other',
};
