/**
 * Human-readable amounts for ingredient lines ("30 ml", "2 dashes", "½ bar spoon", "A few drops", "Top up").
 * Browser-safe; shared by the site and the CLI so both show recipes the same way.
 */
import type { IngredientLine, Quantity, Unit } from './schema.ts';

const UNIT_WORDS: Record<Unit, readonly [singular: string, plural: string]> = {
  ml: ['ml', 'ml'],
  dash: ['dash', 'dashes'],
  drop: ['drop', 'drops'],
  'bar-spoon': ['bar spoon', 'bar spoons'],
  teaspoon: ['teaspoon', 'teaspoons'],
  tablespoon: ['tablespoon', 'tablespoons'],
  piece: ['', ''],
  pinch: ['pinch', 'pinches'],
  splash: ['splash', 'splashes'],
  'top-up': ['top up', 'top up'],
};

const VULGAR_FRACTIONS: Record<string, string> = { '0.25': '¼', '0.5': '½', '0.75': '¾' };

/** `0.5` → `½`, `1.5` → `1½`; millilitres keep decimals (`22.5`). */
export function formatNumber(n: number, unit: Unit): string {
  if (unit === 'ml') return String(n);
  const whole = Math.trunc(n);
  const fraction = VULGAR_FRACTIONS[String(Number((n - whole).toFixed(2)))];
  if (!fraction) return String(n);
  return whole ? `${whole}${fraction}` : fraction;
}

export function formatQuantity(quantity: Quantity, unit: Unit): string {
  if (quantity === null) return '';
  return typeof quantity === 'number'
    ? formatNumber(quantity, unit)
    : `${formatNumber(quantity.min, unit)}–${formatNumber(quantity.max, unit)}`;
}

export interface FormattedAmount {
  /** e.g. "30 ml", "2 dashes", "A few drops", "Top up", "1" (pieces), or "" when there is nothing to show. */
  amount: string;
  /** The line's note, unless the amount already says it ("a few" → "A few drops"). */
  note: string | undefined;
}

export function formatAmount(line: Pick<IngredientLine, 'quantity' | 'unit' | 'note'>): FormattedAmount {
  const { quantity, unit, note } = line;
  const [singular, plural] = UNIT_WORDS[unit];
  if (unit === 'top-up') return { amount: 'Top up', note };
  if (quantity === null) {
    if (note === 'a few' && (unit === 'drop' || unit === 'dash')) return { amount: `A few ${plural}`, note: undefined };
    if (unit === 'drop') return { amount: 'A few drops', note };
    return { amount: singular ? `A ${singular}` : '', note };
  }
  const isOne = typeof quantity === 'number' && quantity <= 1;
  const word = isOne ? singular : plural;
  return { amount: [formatQuantity(quantity, unit), word].filter(Boolean).join(' '), note };
}

/** Single-line text for a line, e.g. "30 ml Gin", "A few drops Egg White (optional)". */
export function formatLine(line: IngredientLine): string {
  const { amount, note } = formatAmount(line);
  return [amount, line.label, note ? `(${note})` : '', line.optional ? '(optional)' : ''].filter(Boolean).join(' ');
}
