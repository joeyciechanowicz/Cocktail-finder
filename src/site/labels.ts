/**
 * Display labels for enum values in the dataset.
 */
import type { Category, Glass } from '../lib/schema.ts';

export const GLASS_LABELS: Record<Glass, string> = {
  cocktail: 'Cocktail glass',
  coupe: 'Coupe',
  rocks: 'Rocks glass',
  'double-rocks': 'Double rocks glass',
  highball: 'Highball',
  collins: 'Collins glass',
  flute: 'Champagne flute',
  'champagne-saucer': 'Champagne saucer',
  wine: 'Wine glass',
  hurricane: 'Hurricane glass',
  'irish-coffee': 'Irish coffee glass',
  'julep-cup': 'Julep cup',
  'mule-mug': 'Copper mule mug',
  goblet: 'Goblet',
  tumbler: 'Tumbler',
  'tiki-mug': 'Tiki mug',
  'clay-mug': 'Clay mug',
};

/** Short key used for styling (`data-category`) and URL filters (`?category=`). */
export const CATEGORY_KEYS: Record<Category, string> = {
  'The Unforgettables': 'unforgettables',
  'Contemporary Classics': 'contemporary',
  'New Era Drinks': 'new-era',
  Other: 'other',
};
