/**
 * Data model for the curated cocktail dataset (`data/cocktails/*.json`, `data/ingredients.json`).
 * See docs/data-style-guide.md for the editorial rules that sit on top of these structural rules.
 */
import { z } from 'zod';

export const CATEGORIES = ['The Unforgettables', 'Contemporary Classics', 'New Era Drinks', 'Other'] as const;

export const UNITS = [
  'ml',
  'dash',
  'drop',
  'bar-spoon',
  'teaspoon',
  'tablespoon',
  'piece',
  'pinch',
  'splash',
  'top-up',
] as const;

/** Units that only make sense with a numeric quantity. */
export const UNITS_REQUIRING_QUANTITY: ReadonlySet<Unit> = new Set(['ml', 'teaspoon', 'tablespoon', 'bar-spoon', 'piece']);

export const GLASSES = [
  'cocktail',
  'coupe',
  'rocks',
  'double-rocks',
  'highball',
  'collins',
  'flute',
  'champagne-saucer',
  'wine',
  'hurricane',
  'irish-coffee',
  'julep-cup',
  'mule-mug',
  'goblet',
  'tumbler',
  'tiki-mug',
  'clay-mug',
] as const;

export const INGREDIENT_GROUPS = [
  'spirit',
  'liqueur',
  'wine',
  'fortified-wine',
  'aperitif',
  'bitters',
  'juice',
  'fruit',
  'syrup',
  'mixer',
  'dairy',
  'egg',
  'herb',
  'spice',
  'pantry',
  'other',
] as const;

export type Unit = (typeof UNITS)[number];
export type Glass = (typeof GLASSES)[number];
export type Category = (typeof CATEGORIES)[number];
export type IngredientGroup = (typeof INGREDIENT_GROUPS)[number];

const kebabId = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be lower-case kebab-case (a-z, 0-9, single hyphens)');

const text = z.string().trim().min(1);

export const QuantitySchema = z
  .union([
    z.number().positive(),
    z
      .object({ min: z.number().positive(), max: z.number().positive() })
      .strict()
      .refine((r) => r.min < r.max, 'range min must be less than max'),
  ])
  .nullable();

export const IngredientSchema = z
  .object({
    id: kebabId,
    name: text,
    group: z.enum(INGREDIENT_GROUPS),
    /** A more generic ingredient this one is a kind of (White Rum → Rum). */
    parent: kebabId.optional(),
    /** Trivial home-made preparation: owning all of these means you can make this (Simple Syrup ← Sugar + Water). */
    madeFrom: z.array(kebabId).min(1).optional(),
    /** Alternative names people may type: synonyms, common brands, other spellings. */
    aliases: z.array(text).optional(),
    /** Assumed to be in every kitchen unless the user turns that off. */
    staple: z.boolean().optional(),
    description: text.optional(),
  })
  .strict();

export const IngredientLineSchema = z
  .object({
    /** Canonical ingredient ids. More than one means "any of these" (Cognac or Brandy). */
    ids: z.array(kebabId).min(1),
    /** Display text for this line, e.g. "Fresh Lime Juice". */
    label: text,
    quantity: QuantitySchema,
    unit: z.enum(UNITS),
    optional: z.boolean().optional(),
    /** Short qualifier shown after the label, e.g. "chilled", "to taste". */
    note: text.optional(),
  })
  .strict();

export const VariationSchema = z
  .object({
    name: text,
    description: text,
  })
  .strict();

export const SourceSchema = z
  .object({
    name: text,
    /** Repo-relative path of the raw source file the record was ingested from. */
    file: text.optional(),
    /** The cocktail's name exactly as it appears in the source. */
    originalName: text.optional(),
    url: z.url().optional(),
  })
  .strict();

export const CocktailSchema = z
  .object({
    slug: kebabId,
    name: text,
    /** Other names and spellings, including the source spelling if it was corrected. */
    aliases: z.array(text).optional(),
    category: z.enum(CATEGORIES),
    glass: z.enum(GLASSES).optional(),
    ingredients: z.array(IngredientLineSchema).min(1),
    method: text,
    garnish: text.optional(),
    variations: z.array(VariationSchema).optional(),
    source: SourceSchema,
  })
  .strict();

export const IngredientCatalogueSchema = z.array(IngredientSchema);

export type Quantity = z.infer<typeof QuantitySchema>;
export type Ingredient = z.infer<typeof IngredientSchema>;
export type IngredientLine = z.infer<typeof IngredientLineSchema>;
export type Variation = z.infer<typeof VariationSchema>;
export type Cocktail = z.infer<typeof CocktailSchema>;

/**
 * A loosely-structured recipe as found in a source, before cleaning.
 * The IBA file already has this shape; other sources are converted to it before staging.
 */
export const RawRecipeSchema = z.object({
  name: text,
  category: z.string().optional(),
  method: z.string().optional(),
  garnish: z.string().optional(),
  ingredients: z
    .array(
      z.object({
        direction: text,
        quantity: z.string().optional(),
        unit: z.string().optional(),
        ingredient: z.string().optional(),
        note: z.string().optional(),
      }),
    )
    .min(1),
});
export type RawRecipe = z.infer<typeof RawRecipeSchema>;
