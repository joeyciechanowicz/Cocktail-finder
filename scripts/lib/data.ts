/**
 * Node-side loading and saving of the curated dataset.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { type Cocktail, CocktailSchema, type Ingredient, IngredientCatalogueSchema } from '../../src/lib/schema.ts';

export const ROOT = resolve(import.meta.dirname, '..', '..');
export const DATA_DIR = join(ROOT, 'data');
export const COCKTAILS_DIR = join(DATA_DIR, 'cocktails');
export const INGREDIENTS_FILE = join(DATA_DIR, 'ingredients.json');
export const SOURCES_DIR = join(DATA_DIR, 'sources');
export const STAGING_DIR = join(DATA_DIR, 'staging');

export const rel = (path: string): string => relative(ROOT, path) || '.';

export function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Stable, diff-friendly JSON: 2-space indent, trailing newline. */
export function writeJson(path: string, value: unknown): void {
  mkdirSync(resolve(path, '..'), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export interface LoadIssue {
  file: string;
  message: string;
}

export interface Loaded<T> {
  items: T[];
  issues: LoadIssue[];
}

export function loadIngredients(): Loaded<Ingredient> {
  if (!existsSync(INGREDIENTS_FILE)) return { items: [], issues: [] };
  let raw: unknown;
  try {
    raw = readJson(INGREDIENTS_FILE);
  } catch (e) {
    return { items: [], issues: [{ file: rel(INGREDIENTS_FILE), message: `invalid JSON: ${(e as Error).message}` }] };
  }
  const parsed = IngredientCatalogueSchema.safeParse(raw);
  if (parsed.success) return { items: parsed.data, issues: [] };
  // Fall back to validating entry by entry so one bad entry doesn't hide the rest.
  const items: Ingredient[] = [];
  const issues: LoadIssue[] = [];
  if (!Array.isArray(raw)) return { items, issues: [{ file: rel(INGREDIENTS_FILE), message: 'must be a JSON array' }] };
  raw.forEach((entry, index) => {
    const one = IngredientCatalogueSchema.element.safeParse(entry);
    if (one.success) items.push(one.data);
    else
      for (const issue of one.error.issues)
        issues.push({
          file: rel(INGREDIENTS_FILE),
          message: `[${index}] ${(entry as { id?: string })?.id ?? '?'}: ${issue.path.join('.') || '(root)'}: ${issue.message}`,
        });
  });
  return { items, issues };
}

export function saveIngredients(ingredients: Ingredient[]): void {
  const sorted = [...ingredients].sort((a, b) => a.id.localeCompare(b.id));
  writeJson(INGREDIENTS_FILE, sorted);
}

export function cocktailPath(slug: string): string {
  return join(COCKTAILS_DIR, `${slug}.json`);
}

export function loadCocktails(): Loaded<Cocktail & { file: string }> {
  const items: Array<Cocktail & { file: string }> = [];
  const issues: LoadIssue[] = [];
  if (!existsSync(COCKTAILS_DIR)) return { items, issues };
  for (const name of readdirSync(COCKTAILS_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const file = rel(join(COCKTAILS_DIR, name));
    let raw: unknown;
    try {
      raw = readJson(join(COCKTAILS_DIR, name));
    } catch (e) {
      issues.push({ file, message: `invalid JSON: ${(e as Error).message}` });
      continue;
    }
    const parsed = CocktailSchema.safeParse(raw);
    if (parsed.success) items.push({ ...parsed.data, file });
    else for (const issue of parsed.error.issues) issues.push({ file, message: `${issue.path.join('.') || '(root)'}: ${issue.message}` });
  }
  return { items, issues };
}

/** Ingredient usage counts across all cocktails, used to rank search results. */
export function usageCounts(cocktails: readonly Cocktail[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of cocktails) for (const id of new Set(c.ingredients.flatMap((l) => l.ids))) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}
