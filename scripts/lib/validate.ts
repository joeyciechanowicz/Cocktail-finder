/**
 * Structural, referential and style checks over the whole dataset.
 */
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { IngredientGraph } from '../../src/lib/ingredients.ts';
import { lintName } from '../../src/lib/names.ts';
import { compact, slugify } from '../../src/lib/normalize.ts';
import { type Cocktail, type Ingredient, UNITS_REQUIRING_QUANTITY } from '../../src/lib/schema.ts';
import { INGREDIENTS_FILE, loadCocktails, loadIngredients, ROOT, readJson, rel, usageCounts } from './data.ts';

export interface Issue {
  level: 'error' | 'warning';
  file: string;
  /** Cocktail slug or ingredient id the issue is about. */
  subject?: string;
  message: string;
}

export interface ValidationResult {
  issues: Issue[];
  ingredients: Ingredient[];
  cocktails: Array<Cocktail & { file: string }>;
}

const sourceNameCache = new Map<string, Set<string> | null>();
function namesInSource(file: string): Set<string> | null {
  if (!sourceNameCache.has(file)) {
    try {
      const raw = readJson(join(ROOT, file));
      const list = Array.isArray(raw) ? raw : (raw as { recipes?: unknown[] }).recipes;
      sourceNameCache.set(file, Array.isArray(list) ? new Set(list.map((r) => String((r as { name?: unknown }).name))) : null);
    } catch {
      sourceNameCache.set(file, null);
    }
  }
  return sourceNameCache.get(file)!;
}

export function validate(): ValidationResult {
  const issues: Issue[] = [];
  const ingFile = rel(INGREDIENTS_FILE);
  const ing = loadIngredients();
  const ckt = loadCocktails();
  for (const i of [...ing.issues, ...ckt.issues]) issues.push({ level: 'error', ...i });

  const ingredients = ing.items;
  const cocktails = ckt.items;
  const graph = new IngredientGraph(ingredients);
  const err = (file: string, subject: string | undefined, message: string) => issues.push({ level: 'error', file, subject, message });
  const warn = (file: string, subject: string | undefined, message: string) => issues.push({ level: 'warning', file, subject, message });

  // ── Ingredient catalogue ──────────────────────────────────────────────
  const seenIds = new Set<string>();
  const nameOwner = new Map<string, string>(); // folded name/alias → ingredient id
  ingredients.forEach((i, index) => {
    if (seenIds.has(i.id)) err(ingFile, i.id, `duplicate id "${i.id}"`);
    seenIds.add(i.id);
    if (index > 0 && ingredients[index - 1]!.id.localeCompare(i.id) > 0)
      warn(ingFile, i.id, 'catalogue is not sorted by id (any `ingredient add/update` command re-sorts it)');

    for (const [label, value] of [['name', i.name], ...(i.aliases ?? []).map((a) => ['alias', a] as const)] as const) {
      const key = compact(value);
      const owner = nameOwner.get(key);
      if (owner && owner !== i.id) err(ingFile, i.id, `${label} "${value}" collides with ingredient "${owner}"`);
      else if (owner === i.id && label === 'alias') warn(ingFile, i.id, `alias "${value}" duplicates its name or another alias`);
      nameOwner.set(key, i.id);
    }
    for (const issue of lintName(i.name))
      (issue.level === 'error' ? err : warn)(
        ingFile,
        i.id,
        `name "${i.name}" ${issue.message}${issue.suggestion ? ` → "${issue.suggestion}"` : ''}`,
      );
    for (const a of i.aliases ?? [])
      for (const issue of lintName(a)) if (issue.level === 'error') err(ingFile, i.id, `alias "${a}" ${issue.message}`);

    if (i.parent) {
      if (i.parent === i.id) err(ingFile, i.id, 'is its own parent');
      else if (!graph.get(i.parent)) err(ingFile, i.id, `parent "${i.parent}" does not exist`);
      const cycle = graph.findCycle(i.id);
      if (cycle) err(ingFile, i.id, `parent chain is cyclic: ${[...cycle, i.id].join(' → ')}`);
    }
    for (const m of i.madeFrom ?? []) {
      if (m === i.id) err(ingFile, i.id, 'lists itself in madeFrom');
      else if (!graph.get(m)) err(ingFile, i.id, `madeFrom "${m}" does not exist`);
    }
  });

  const usage = usageCounts(cocktails);
  const referenced = new Set(ingredients.flatMap((i) => [...(i.parent ? [i.parent] : []), ...(i.madeFrom ?? [])]));
  for (const i of ingredients) {
    if (!usage.has(i.id) && !referenced.has(i.id) && !i.staple) warn(ingFile, i.id, 'is not used by any cocktail, parent or madeFrom');
  }

  // ── Cocktails ─────────────────────────────────────────────────────────
  const cocktailNameOwner = new Map<string, string>();
  for (const c of cocktails) {
    const f = c.file;
    if (basename(f) !== `${c.slug}.json`) err(f, c.slug, `file name must be "${c.slug}.json"`);
    const expectedSlug = slugify(c.name);
    if (c.slug !== expectedSlug) err(f, c.slug, `slug must be derived from the name: "${expectedSlug}"`);

    for (const [label, value] of [['name', c.name], ...(c.aliases ?? []).map((a) => ['alias', a] as const)] as const) {
      const key = compact(value);
      const owner = cocktailNameOwner.get(key);
      if (owner && owner !== c.slug) err(f, c.slug, `${label} "${value}" collides with cocktail "${owner}" (possible duplicate)`);
      else if (owner === c.slug && label === 'alias')
        warn(f, c.slug, `alias "${value}" is the same as its name or another alias once normalised; remove it`);
      cocktailNameOwner.set(key, c.slug);
    }
    for (const issue of lintName(c.name))
      (issue.level === 'error' ? err : warn)(
        f,
        c.slug,
        `name "${c.name}" ${issue.message}${issue.suggestion ? ` → "${issue.suggestion}"` : ''}`,
      );
    for (const a of c.aliases ?? [])
      for (const issue of lintName(a)) if (issue.level === 'error') err(f, c.slug, `alias "${a}" ${issue.message}`);

    const seenInRecipe = new Map<string, number>();
    c.ingredients.forEach((line, n) => {
      const where = `ingredients[${n}] "${line.label}"`;
      for (const id of line.ids) {
        if (!graph.get(id))
          err(f, c.slug, `${where}: unknown ingredient id "${id}" (find one with \`npm run cocktail -- ingredient search\`)`);
        seenInRecipe.set(id, (seenInRecipe.get(id) ?? 0) + 1);
      }
      if (line.ids.length > 1) {
        for (const a of line.ids)
          for (const b of line.ids) {
            if (a < b && graph.related(a).has(b))
              warn(f, c.slug, `${where}: alternatives "${a}" and "${b}" are related in the hierarchy; the more generic one is enough`);
          }
      }
      for (const issue of lintName(line.label))
        (issue.level === 'error' ? err : warn)(
          f,
          c.slug,
          `${where}: label ${issue.message}${issue.suggestion ? ` → "${issue.suggestion}"` : ''}`,
        );
      if (UNITS_REQUIRING_QUANTITY.has(line.unit) && line.quantity === null)
        err(f, c.slug, `${where}: unit "${line.unit}" needs a quantity`);
      if (line.unit === 'top-up' && line.quantity !== null) warn(f, c.slug, `${where}: "top-up" lines normally have quantity null`);
      if (line.note && /optional/i.test(line.note))
        warn(f, c.slug, `${where}: use "optional": true rather than writing "optional" in the note`);
    });
    for (const [id, count] of seenInRecipe) if (count > 1) warn(f, c.slug, `ingredient "${id}" appears on ${count} lines`);

    if (/\bnotes?\s*:/i.test(c.method))
      warn(f, c.slug, 'method still contains a "Note:"; move variations to `variations` and drop or rewrite other notes');
    if (/\s{2,}/.test(c.method)) warn(f, c.slug, 'method has repeated whitespace');
    if (!/[.!]$/.test(c.method.trim())) warn(f, c.slug, 'method should end with a full stop');
    if (c.garnish !== undefined) {
      if (/^garnish(ed)?\b/i.test(c.garnish)) warn(f, c.slug, 'garnish should be a noun phrase without "Garnish with"');
      if (/^n\/?a\b/i.test(c.garnish)) warn(f, c.slug, 'garnish "N/A": omit the field instead');
    }
    if (!c.glass) warn(f, c.slug, 'no glass set');
    for (const v of c.variations ?? [])
      for (const issue of lintName(v.name))
        (issue.level === 'error' ? err : warn)(
          f,
          c.slug,
          `variation "${v.name}" ${issue.message}${issue.suggestion ? ` → "${issue.suggestion}"` : ''}`,
        );

    if (c.source.file) {
      if (!existsSync(join(ROOT, c.source.file))) err(f, c.slug, `source.file "${c.source.file}" does not exist`);
      else if (c.source.originalName) {
        const names = namesInSource(c.source.file);
        if (names && !names.has(c.source.originalName))
          err(f, c.slug, `source.originalName "${c.source.originalName}" is not in ${c.source.file}`);
      }
    }
  }

  return { issues, ingredients, cocktails };
}
