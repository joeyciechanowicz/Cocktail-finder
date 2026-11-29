#!/usr/bin/env node
/**
 * Data CLI for the cocktail dataset. Used by people and by the ingestion agents
 * (.claude/skills/ingest-cocktails). Run `npm run cocktail -- help`.
 */
import { existsSync, readdirSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { type ParseArgsConfig, parseArgs } from 'node:util';
import { type FuzzyMatch, fuzzySearch, type Searchable, Tier } from '../src/lib/fuzzy.ts';
import { IngredientGraph } from '../src/lib/ingredients.ts';
import { coveredIngredients, findCocktails, suggestNextIngredients } from '../src/lib/match.ts';
import { lintName, toTitleCase } from '../src/lib/names.ts';
import { compact, slugify } from '../src/lib/normalize.ts';
import {
  type Cocktail,
  INGREDIENT_GROUPS,
  type Ingredient,
  type IngredientLine,
  IngredientSchema,
  type RawRecipe,
  RawRecipeSchema,
} from '../src/lib/schema.ts';
import {
  COCKTAILS_DIR,
  cocktailPath,
  loadCocktails,
  loadIngredients,
  ROOT,
  readJson,
  rel,
  STAGING_DIR,
  saveIngredients,
  usageCounts,
  writeJson,
} from './lib/data.ts';
import { type Issue, validate } from './lib/validate.ts';

// ── helpers ──────────────────────────────────────────────────────────────

class UsageError extends Error {}

const out = (s = '') => process.stdout.write(`${s}\n`);
const json = (v: unknown) => out(JSON.stringify(v, null, 2));

function parse<T extends NonNullable<ParseArgsConfig['options']>>(args: string[], options: T) {
  return parseArgs({ args, options: { json: { type: 'boolean' }, ...options }, allowPositionals: true, strict: true });
}

function loadAll() {
  const ingredients = loadIngredients();
  const cocktails = loadCocktails();
  const loadErrors = [...ingredients.issues, ...cocktails.issues];
  if (loadErrors.length) {
    process.stderr.write(`warning: ${loadErrors.length} record(s) failed to load; run \`npm run validate\`\n`);
  }
  const graph = new IngredientGraph(ingredients.items);
  const usage = usageCounts(cocktails.items);
  return { ingredients: ingredients.items, cocktails: cocktails.items, graph, usage };
}

const ingredientSearchables = (ingredients: Ingredient[], usage: Map<string, number>): Array<Ingredient & Searchable> =>
  ingredients.map((i) => ({ ...i, weight: usage.get(i.id) ?? 0 }));

const tierName = (t: Tier) => Object.entries(Tier).find(([, v]) => v === t)?.[0] ?? String(t);

function formatQuantity(line: IngredientLine): string {
  const q = line.quantity;
  const qty = q === null ? '' : typeof q === 'number' ? String(q) : `${q.min}–${q.max}`;
  const unit = line.unit === 'top-up' ? 'top up with' : line.unit === 'piece' ? '' : line.unit.replace('-', ' ');
  return [qty, unit].filter(Boolean).join(' ');
}

function describeCocktail(c: Cocktail, graph: IngredientGraph): string {
  const lines = [`${c.name}  (${c.slug})`, `  category: ${c.category}${c.glass ? `   glass: ${c.glass}` : ''}`];
  if (c.aliases?.length) lines.push(`  aliases: ${c.aliases.join(', ')}`);
  lines.push('  ingredients:');
  for (const l of c.ingredients) {
    const ids = l.ids.map((id) => (graph.get(id) ? id : `${id} (UNKNOWN)`)).join(' | ');
    lines.push(
      `    - ${[formatQuantity(l), l.label].filter(Boolean).join(' ')}${l.note ? ` (${l.note})` : ''}${l.optional ? ' [optional]' : ''}   → ${ids}`,
    );
  }
  lines.push(`  method: ${c.method}`);
  if (c.garnish) lines.push(`  garnish: ${c.garnish}`);
  for (const v of c.variations ?? []) lines.push(`  variation: ${v.name}: ${v.description}`);
  lines.push(
    `  source: ${c.source.name}${c.source.originalName ? ` "${c.source.originalName}"` : ''}${c.source.file ? ` in ${c.source.file}` : ''}`,
  );
  return lines.join('\n');
}

function printIssues(issues: Issue[]) {
  const byFile = Map.groupBy(issues, (i) => i.file);
  for (const [file, list] of byFile) {
    out(file);
    for (const i of list) out(`  ${i.level === 'error' ? 'error  ' : 'warning'} ${i.subject ? `[${i.subject}] ` : ''}${i.message}`);
  }
}

function list(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return (Array.isArray(value) ? value : [value])
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);
}

function loadRawRecipes(file: string): RawRecipe[] {
  const raw = readJson(file);
  const items = Array.isArray(raw) ? raw : (raw as { recipes?: unknown }).recipes;
  if (!Array.isArray(items)) throw new UsageError(`${file}: expected a JSON array of recipes, or { "recipes": [...] }`);
  const problems: string[] = [];
  const recipes = items.map((r, i) => {
    const parsed = RawRecipeSchema.safeParse(r);
    if (!parsed.success)
      problems.push(
        `  [${i}] ${(r as { name?: string })?.name ?? '?'}: ${parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`,
      );
    return parsed.data!;
  });
  if (problems.length)
    throw new UsageError(`${file} has recipes that don't match the raw recipe shape (see docs/ingestion.md):\n${problems.join('\n')}`);
  return recipes;
}

// ── commands ─────────────────────────────────────────────────────────────

const HELP = `cocktail — data tools for Cocktail Finder

Usage: npm run cocktail -- <command> [options]      (add --json to most commands for machine-readable output)

Dataset
  validate [--only <slug|id>,...] [--strict]       Check schema, references, duplicates and style. Exit 1 on errors
                                                   (or on warnings too with --strict).
  stats                                            Counts of cocktails, ingredients, groups.

Ingredients (data/ingredients.json)
  ingredient search <text> [--limit n]             Fuzzy search the catalogue by name and alias.
  ingredient show <id>                             Details, hierarchy and the cocktails that use it.
  ingredient tree [<id>]                           Print the parent/child hierarchy.
  ingredient list [--group <group>]                List ingredients.
  ingredient add --id <id> --name <name> --group <group>
                 [--parent <id>] [--alias <a>]... [--made-from <id>,...] [--staple] [--description <text>]
                                                   Add a canonical ingredient (refuses collisions).
  ingredient update <id> [--name] [--group] [--parent <id>|--no-parent] [--add-alias <a>]... [--remove-alias <a>]...
                 [--made-from <id>,...|--no-made-from] [--staple|--no-staple] [--description <text>]
  ingredient rename <old-id> <new-id>              Change an id everywhere (catalogue and cocktails).

Cocktails (data/cocktails/<slug>.json)
  cocktail search <text> [--limit n]               Fuzzy search names and aliases (use to spot duplicates).
  cocktail show <slug>                             Print a cleaned record in readable form.
  cocktail source <slug>                           Print the raw source record a cocktail was ingested from.
  cocktail list                                    All cocktails A–Z.

Names
  name check <name>...                             Lint a cocktail/ingredient name; print Title Case suggestion and slug.

Ingestion
  stage <raw-file.json> --source-name <name> [--batch <name>] [--url <url>]
                                                   Split a raw source into data/staging/<batch>/ with a manifest of
                                                   possible duplicates and ingredient-resolution candidates.
  batch status <batch>                             Progress of a staged batch: map coverage, written, valid.

Matching
  can-make --have <id>,... [--no-staples] [--max-missing n]
                                                   Show what can be made (to check hierarchy decisions).
`;

function cmdValidate(args: string[]): number {
  const { values } = parse(args, { only: { type: 'string', multiple: true }, strict: { type: 'boolean' } });
  const only = new Set(list(values.only));
  const result = validate();
  const issues = only.size
    ? result.issues.filter((i) => (i.subject && only.has(i.subject)) || [...only].some((o) => i.file.endsWith(`/${o}.json`)))
    : result.issues;
  const errors = issues.filter((i) => i.level === 'error').length;
  const warnings = issues.length - errors;
  if (values.json) json({ ok: errors === 0 && (!values.strict || warnings === 0), errors, warnings, issues });
  else {
    printIssues(issues);
    out(
      `${result.cocktails.length} cocktails, ${result.ingredients.length} ingredients: ${errors} error(s), ${warnings} warning(s)${only.size ? ` (filtered to ${[...only].join(', ')})` : ''}`,
    );
  }
  return errors > 0 || (values.strict && warnings > 0) ? 1 : 0;
}

function cmdStats(args: string[]): number {
  const { values } = parse(args, {});
  const { ingredients, cocktails, usage } = loadAll();
  const byCategory = Object.fromEntries([...Map.groupBy(cocktails, (c) => c.category).entries()].map(([k, v]) => [k, v.length]));
  const byGroup = Object.fromEntries([...Map.groupBy(ingredients, (i) => i.group).entries()].map(([k, v]) => [k, v.length]));
  const top = [...usage.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const stats = { cocktails: cocktails.length, ingredients: ingredients.length, byCategory, byGroup, mostUsed: Object.fromEntries(top) };
  if (values.json) json(stats);
  else for (const [k, v] of Object.entries(stats)) out(`${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
  return 0;
}

function printMatches<T extends Searchable>(matches: FuzzyMatch<T>[], describe: (m: FuzzyMatch<T>) => string) {
  if (!matches.length) out('no matches');
  for (const m of matches) out(describe(m));
}

function cmdIngredient(args: string[]): number {
  const [sub, ...rest] = args;
  switch (sub) {
    case 'search': {
      const { values, positionals } = parse(rest, { limit: { type: 'string' } });
      const query = positionals.join(' ');
      if (!query) throw new UsageError('ingredient search <text>');
      const { ingredients, usage } = loadAll();
      const matches = fuzzySearch(query, ingredientSearchables(ingredients, usage), { limit: Number(values.limit ?? 8) });
      if (values.json)
        json(
          matches.map((m) => ({
            id: m.item.id,
            name: m.item.name,
            group: m.item.group,
            parent: m.item.parent,
            match: tierName(m.tier),
            matched: m.matched,
            usedBy: m.item.weight,
          })),
        );
      else
        printMatches(
          matches,
          (m) =>
            `${m.item.id.padEnd(28)} ${m.item.name.padEnd(28)} ${m.item.group.padEnd(14)} ${tierName(m.tier).toLowerCase()}${m.matchedAlias ? ` via alias "${m.matched}"` : ''}${m.item.parent ? `  parent: ${m.item.parent}` : ''}  used by ${m.item.weight}`,
        );
      return 0;
    }
    case 'show': {
      const { values, positionals } = parse(rest, {});
      const id = positionals[0];
      if (!id) throw new UsageError('ingredient show <id>');
      const { graph, cocktails } = loadAll();
      const i = graph.get(id);
      if (!i) {
        process.stderr.write(`no ingredient "${id}"; try \`ingredient search ${id}\`\n`);
        return 1;
      }
      const usedBy = cocktails.filter((c) => c.ingredients.some((l) => l.ids.includes(id))).map((c) => c.slug);
      const coveredBy = cocktails
        .filter((c) => !usedBy.includes(c.slug) && c.ingredients.some((l) => l.ids.some((x) => graph.related(id).has(x))))
        .map((c) => c.slug);
      const detail = {
        ...i,
        ancestors: graph.ancestors(id),
        children: graph.children(id),
        descendants: graph.descendants(id),
        usedBy,
        alsoMatches: coveredBy,
      };
      if (values.json) json(detail);
      else for (const [k, v] of Object.entries(detail)) out(`${k}: ${Array.isArray(v) ? v.join(', ') || '—' : v}`);
      return 0;
    }
    case 'tree': {
      const { positionals } = parse(rest, {});
      const { ingredients, graph, usage } = loadAll();
      const roots = positionals[0]
        ? [positionals[0]]
        : ingredients.filter((i) => !i.parent && graph.children(i.id).length).map((i) => i.id);
      const walk = (id: string, depth: number) => {
        out(`${'  '.repeat(depth)}${id}  (${graph.get(id)?.name ?? '?'}, used by ${usage.get(id) ?? 0})`);
        for (const c of [...graph.children(id)].sort()) walk(c, depth + 1);
      };
      for (const r of roots) walk(r, 0);
      if (!positionals[0])
        out(
          `\n${ingredients.filter((i) => !i.parent && !graph.children(i.id).length).length} ingredients have no parent or children (not shown).`,
        );
      return 0;
    }
    case 'list': {
      const { values } = parse(rest, { group: { type: 'string' } });
      const { ingredients, usage } = loadAll();
      const items = ingredients.filter((i) => !values.group || i.group === values.group);
      if (values.json) json(items.map((i) => ({ ...i, usedBy: usage.get(i.id) ?? 0 })));
      else
        for (const i of items)
          out(
            `${i.id.padEnd(30)} ${i.name.padEnd(30)} ${i.group.padEnd(14)} ${i.parent ? `< ${i.parent}` : ''}${i.staple ? ' [staple]' : ''}`,
          );
      return 0;
    }
    case 'add':
    case 'update': {
      const { values, positionals } = parse(rest, {
        id: { type: 'string' },
        name: { type: 'string' },
        group: { type: 'string' },
        parent: { type: 'string' },
        'no-parent': { type: 'boolean' },
        alias: { type: 'string', multiple: true },
        'add-alias': { type: 'string', multiple: true },
        'remove-alias': { type: 'string', multiple: true },
        'made-from': { type: 'string' },
        'no-made-from': { type: 'boolean' },
        staple: { type: 'boolean' },
        'no-staple': { type: 'boolean' },
        description: { type: 'string' },
      });
      const { ingredients, graph } = loadAll();
      let entry: Record<string, unknown>;
      if (sub === 'add') {
        if (!values.id || !values.name || !values.group) throw new UsageError('ingredient add --id <id> --name <name> --group <group>');
        if (graph.get(values.id)) throw new UsageError(`ingredient "${values.id}" already exists; use \`ingredient update\``);
        entry = { id: values.id, name: values.name, group: values.group };
      } else {
        const id = positionals[0];
        const existing = id ? graph.get(id) : undefined;
        if (!existing) throw new UsageError(`ingredient update <existing-id> …${id ? ` ("${id}" not found)` : ''}`);
        entry = structuredClone(existing);
        if (values.name) entry.name = values.name;
        if (values.group) entry.group = values.group;
      }
      if (values.parent) entry.parent = values.parent;
      if (values['no-parent']) delete entry.parent;
      const aliases = new Set<string>((entry.aliases as string[] | undefined) ?? []);
      for (const a of [...(values.alias ?? []), ...(values['add-alias'] ?? [])]) aliases.add(a.trim());
      for (const a of values['remove-alias'] ?? []) aliases.delete(a.trim());
      if (aliases.size) entry.aliases = [...aliases];
      else delete entry.aliases;
      if (values['made-from']) entry.madeFrom = list(values['made-from']);
      if (values['no-made-from']) delete entry.madeFrom;
      if (values.staple) entry.staple = true;
      if (values['no-staple']) delete entry.staple;
      if (values.description) entry.description = values.description;

      const parsed = IngredientSchema.safeParse(entry);
      if (!parsed.success)
        throw new UsageError(
          `${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n')}\n(groups: ${INGREDIENT_GROUPS.join(', ')})`,
        );
      const next = parsed.data;
      const problems: string[] = [];
      for (const value of [next.name, ...(next.aliases ?? [])]) {
        const clash = ingredients.find(
          (o) => o.id !== next.id && [o.name, ...(o.aliases ?? [])].some((x) => compact(x) === compact(value)),
        );
        if (clash) problems.push(`"${value}" is already used by "${clash.id}" (${clash.name})`);
      }
      if (next.parent && !graph.get(next.parent)) problems.push(`parent "${next.parent}" does not exist`);
      if (next.parent && (next.parent === next.id || graph.descendants(next.id).includes(next.parent)))
        problems.push(`parent "${next.parent}" would create a cycle`);
      for (const m of next.madeFrom ?? []) if (!graph.get(m)) problems.push(`madeFrom "${m}" does not exist`);
      for (const issue of lintName(next.name)) if (issue.level === 'error') problems.push(`name ${issue.message}`);
      if (problems.length) throw new UsageError(problems.join('\n'));
      const warnings = lintName(next.name).filter((i) => i.level === 'warning');

      saveIngredients([...ingredients.filter((i) => i.id !== next.id), next]);
      if (values.json) json({ ok: true, ingredient: next, warnings });
      else {
        out(`${sub === 'add' ? 'added' : 'updated'} ${next.id}: ${JSON.stringify(next)}`);
        for (const w of warnings) out(`warning: name ${w.message}${w.suggestion ? ` → "${w.suggestion}"` : ''}`);
      }
      return 0;
    }
    case 'rename': {
      const [from, to] = parse(rest, {}).positionals;
      if (!from || !to) throw new UsageError('ingredient rename <old-id> <new-id>');
      const { ingredients, cocktails, graph } = loadAll();
      if (!graph.get(from)) throw new UsageError(`no ingredient "${from}"`);
      if (graph.get(to)) throw new UsageError(`"${to}" already exists`);
      const swap = (id: string) => (id === from ? to : id);
      saveIngredients(
        ingredients.map((i) => {
          const next: Ingredient = { ...i, id: swap(i.id) };
          if (i.parent) next.parent = swap(i.parent);
          if (i.madeFrom) next.madeFrom = i.madeFrom.map(swap);
          return next;
        }),
      );
      let changed = 0;
      for (const { file, ...c } of cocktails) {
        if (!c.ingredients.some((l) => l.ids.includes(from))) continue;
        writeJson(join(ROOT, file), { ...c, ingredients: c.ingredients.map((l) => ({ ...l, ids: l.ids.map(swap) })) });
        changed++;
      }
      out(`renamed ${from} → ${to} (${changed} cocktail file(s) updated)`);
      return 0;
    }
    default:
      throw new UsageError(`unknown ingredient command "${sub ?? ''}"`);
  }
}

function cmdCocktail(args: string[]): number {
  const [sub, ...rest] = args;
  const { values, positionals } = parse(rest, { limit: { type: 'string' } });
  const { cocktails, graph } = loadAll();
  switch (sub) {
    case 'search': {
      const query = positionals.join(' ');
      if (!query) throw new UsageError('cocktail search <text>');
      const matches = fuzzySearch(
        query,
        cocktails.map((c) => ({ ...c, id: c.slug })),
        { limit: Number(values.limit ?? 8) },
      );
      if (values.json) json(matches.map((m) => ({ slug: m.item.slug, name: m.item.name, match: tierName(m.tier), matched: m.matched })));
      else
        printMatches(
          matches,
          (m) =>
            `${m.item.slug.padEnd(28)} ${m.item.name.padEnd(28)} ${tierName(m.tier).toLowerCase()}${m.matchedAlias ? ` via alias "${m.matched}"` : ''}`,
        );
      return 0;
    }
    case 'show':
    case 'source': {
      const slug = positionals[0];
      const c = cocktails.find((x) => x.slug === slug);
      if (!c) {
        process.stderr.write(`no cocktail "${slug ?? ''}"; try \`cocktail search\`\n`);
        return 1;
      }
      if (sub === 'show') {
        if (values.json) json(c);
        else out(describeCocktail(c, graph));
        return 0;
      }
      if (!c.source.file || !c.source.originalName) throw new UsageError(`${slug} has no source.file/originalName`);
      const raw = loadRawRecipes(join(ROOT, c.source.file)).filter((r) => r.name === c.source.originalName);
      if (!raw.length) throw new UsageError(`"${c.source.originalName}" not found in ${c.source.file}`);
      json(raw.length === 1 ? raw[0] : raw);
      return 0;
    }
    case 'list': {
      const sorted = [...cocktails].sort((a, b) => a.name.localeCompare(b.name));
      if (values.json) json(sorted.map(({ slug, name, category }) => ({ slug, name, category })));
      else for (const c of sorted) out(`${c.slug.padEnd(28)} ${c.name.padEnd(28)} ${c.category}`);
      return 0;
    }
    default:
      throw new UsageError(`unknown cocktail command "${sub ?? ''}"`);
  }
}

function cmdName(args: string[]): number {
  const [sub, ...rest] = args;
  if (sub !== 'check') throw new UsageError('name check <name>...');
  const { values, positionals } = parse(rest, {});
  if (!positionals.length) throw new UsageError('name check <name>...');
  const results = positionals.map((name) => ({
    name,
    titleCase: toTitleCase(name.trim().replace(/\s+/g, ' ')),
    slug: slugify(name),
    issues: lintName(name),
  }));
  if (values.json) json(results);
  else
    for (const r of results) {
      out(`"${r.name}"  slug: ${r.slug}  title case: "${r.titleCase}"`);
      for (const i of r.issues) out(`  ${i.level}: ${i.message}${i.suggestion ? ` → "${i.suggestion}"` : ''}`);
      if (!r.issues.length) out('  ok');
    }
  return results.some((r) => r.issues.some((i) => i.level === 'error')) ? 1 : 0;
}

function cmdStage(args: string[]): number {
  const { values, positionals } = parse(args, { 'source-name': { type: 'string' }, batch: { type: 'string' }, url: { type: 'string' } });
  const input = positionals[0];
  if (!input || !values['source-name']) throw new UsageError('stage <raw-file.json> --source-name <name> [--batch <name>]');
  const file = resolve(input);
  if (!existsSync(file)) throw new UsageError(`${input} does not exist`);
  if (!rel(file).startsWith('data/sources/'))
    throw new UsageError(`keep raw sources in data/sources/ so records can point at them (got ${rel(file)})`);
  const recipes = loadRawRecipes(file);
  const batch = values.batch ?? `${slugify(basename(file, extname(file)))}-${new Date().toISOString().slice(0, 10)}`;
  const dir = join(STAGING_DIR, batch);
  if (existsSync(dir)) throw new UsageError(`batch ${rel(dir)} already exists; pick another --batch or delete it`);

  const { ingredients, cocktails, usage } = loadAll();
  const cocktailIndex = cocktails.map((c) => ({ ...c, id: c.slug }));
  const ingIndex = ingredientSearchables(ingredients, usage);

  const slugs = new Map<string, number>();
  const staged = recipes.map((raw) => {
    let slug = slugify(raw.name);
    const n = slugs.get(slug) ?? 0;
    slugs.set(slug, n + 1);
    if (n) slug = `${slug}-${n + 1}`;
    const duplicates = fuzzySearch(raw.name, cocktailIndex, { limit: 3 })
      .filter((m) => m.tier <= Tier.WordPrefix || m.tier === Tier.Typo)
      .map((m) => ({ slug: m.item.slug, name: m.item.name, match: tierName(m.tier) }));
    const record = {
      slug,
      source: { name: values['source-name']!, file: rel(file), originalName: raw.name, ...(values.url ? { url: values.url } : {}) },
      raw,
      duplicates,
    };
    writeJson(join(dir, 'recipes', `${slug}.json`), record);
    return record;
  });

  const rawIngredients = new Map<string, { raw: string; uses: Array<{ slug: string; direction: string }> }>();
  for (const s of staged) {
    for (const line of s.raw.ingredients) {
      const key = (line.ingredient ?? line.direction).normalize('NFC').trim();
      const entry = rawIngredients.get(key) ?? { raw: key, uses: [] };
      entry.uses.push({ slug: s.slug, direction: line.direction });
      rawIngredients.set(key, entry);
    }
  }
  const ingredientEntries = [...rawIngredients.values()]
    .sort((a, b) => a.raw.localeCompare(b.raw))
    .map((e) => {
      const candidates = fuzzySearch(e.raw, ingIndex, { limit: 3 }).map((m) => ({
        id: m.item.id,
        name: m.item.name,
        match: tierName(m.tier),
      }));
      return { ...e, candidates };
    });
  // Pre-fill exact matches; the ingredient curator resolves the rest.
  const map = Object.fromEntries(
    ingredientEntries.map((e) => [e.raw, e.candidates[0]?.match === 'Exact' ? { ids: [e.candidates[0].id] } : { ids: [] }]),
  );
  writeJson(join(dir, 'ingredient-map.json'), map);
  writeJson(join(dir, 'manifest.json'), {
    batch,
    source: { name: values['source-name'], file: rel(file), ...(values.url ? { url: values.url } : {}) },
    createdAt: new Date().toISOString(),
    recipes: staged.map((s) => ({
      slug: s.slug,
      name: s.raw.name,
      file: rel(join(dir, 'recipes', `${s.slug}.json`)),
      duplicates: s.duplicates,
    })),
    ingredients: ingredientEntries,
  });

  const dupes = staged.filter((s) => s.duplicates.length);
  const unresolved = Object.values(map).filter((m) => !m.ids.length).length;
  const summary = {
    batch,
    dir: rel(dir),
    recipes: staged.length,
    possibleDuplicates: dupes.map((d) => ({ slug: d.slug, matches: d.duplicates })),
    rawIngredients: ingredientEntries.length,
    unresolvedIngredients: unresolved,
  };
  if (values.json) json(summary);
  else {
    out(`staged ${staged.length} recipes into ${rel(dir)}/`);
    out(`  ${ingredientEntries.length} distinct raw ingredient strings, ${unresolved} not exactly matched (see ingredient-map.json)`);
    out(`  ${dupes.length} possible duplicate(s) of existing cocktails${dupes.length ? ':' : ''}`);
    for (const d of dupes) out(`    ${d.slug} ↔ ${d.duplicates.map((x) => `${x.slug} (${x.match})`).join(', ')}`);
  }
  return 0;
}

function cmdBatch(args: string[]): number {
  const [sub, ...rest] = args;
  if (sub !== 'status') throw new UsageError('batch status <batch>');
  const { values, positionals } = parse(rest, {});
  const batch = positionals[0];
  if (!batch) {
    const batches = existsSync(STAGING_DIR) ? readdirSync(STAGING_DIR) : [];
    out(batches.length ? batches.join('\n') : 'no staged batches');
    return 0;
  }
  const dir = join(STAGING_DIR, batch);
  if (!existsSync(join(dir, 'manifest.json'))) throw new UsageError(`no batch at ${rel(dir)}`);
  const manifest = readJson(join(dir, 'manifest.json')) as { source: { file: string }; recipes: Array<{ slug: string; name: string }> };
  const map = readJson(join(dir, 'ingredient-map.json')) as Record<string, { ids: string[]; skip?: string }>;
  const { graph, cocktails } = loadAll();
  const unmapped = Object.entries(map)
    .filter(([, v]) => !v.ids.length && !v.skip)
    .map(([k]) => k);
  const unknownIds = Object.entries(map).flatMap(([k, v]) => v.ids.filter((id) => !graph.get(id)).map((id) => `${k} → ${id}`));
  // A cleaned record belongs to a staged recipe if it points back at the same source entry (its slug may have changed).
  const recordFor = (r: { slug: string; name: string }) =>
    cocktails.find((c) => c.source.file === manifest.source.file && c.source.originalName === r.name) ??
    (existsSync(cocktailPath(r.slug)) ? cocktails.find((c) => c.slug === r.slug) : undefined);
  const written = manifest.recipes.filter((r) => recordFor(r));
  const pending = manifest.recipes.filter((r) => !recordFor(r)).map((r) => r.slug);
  const renamed = manifest.recipes.flatMap((r) => {
    const c = recordFor(r);
    return c && c.slug !== r.slug ? [`${r.slug} → ${c.slug}`] : [];
  });
  const result = validate();
  const slugs = new Set(manifest.recipes.map((r) => recordFor(r)?.slug ?? r.slug));
  const batchIssues = result.issues.filter((i) => i.subject && slugs.has(i.subject));
  const status = {
    batch,
    recipes: manifest.recipes.length,
    ingredientMap: { total: Object.keys(map).length, unmapped, unknownIds },
    written: written.length,
    renamed,
    pending,
    errors: batchIssues.filter((i) => i.level === 'error').length,
    warnings: batchIssues.filter((i) => i.level === 'warning').length,
  };
  if (values.json) json(status);
  else {
    out(`batch ${batch}: ${status.recipes} recipes`);
    out(
      `  ingredient map: ${status.ingredientMap.total - unmapped.length}/${status.ingredientMap.total} resolved${unmapped.length ? `; unmapped: ${unmapped.join(' | ')}` : ''}`,
    );
    if (unknownIds.length) out(`  map points at unknown ids: ${unknownIds.join('; ')}`);
    out(
      `  written to ${rel(COCKTAILS_DIR)}: ${status.written}/${status.recipes}${pending.length ? `; pending: ${pending.join(', ')}` : ''}${renamed.length ? `; renamed: ${renamed.join(', ')}` : ''}`,
    );
    out(`  validation for this batch: ${status.errors} error(s), ${status.warnings} warning(s)`);
  }
  return unmapped.length || unknownIds.length || pending.length || status.errors ? 1 : 0;
}

function cmdCanMake(args: string[]): number {
  const { values } = parse(args, {
    have: { type: 'string', multiple: true },
    'no-staples': { type: 'boolean' },
    'max-missing': { type: 'string' },
  });
  const { cocktails, graph } = loadAll();
  const owned = list(values.have);
  for (const id of owned) if (!graph.get(id)) throw new UsageError(`unknown ingredient "${id}"`);
  const options = { assumeStaples: !values['no-staples'] };
  const covered = coveredIngredients(owned, graph, options);
  const matches = findCocktails(cocktails, covered, Number(values['max-missing'] ?? 1));
  const suggestions = suggestNextIngredients(cocktails, new Set(owned), graph, options);
  if (values.json) {
    json({
      matches: matches.map((m) => ({ slug: m.cocktail.slug, missing: m.missing.map((l) => l.ids) })),
      suggestions: suggestions.map((s) => ({ id: s.id, unlocks: s.unlocks.map((c) => c.slug) })),
    });
    return 0;
  }
  for (const m of matches)
    out(
      `${m.missing.length ? `missing ${m.missing.length}` : 'can make '}  ${m.cocktail.name}${m.missing.length ? `  — needs ${m.missing.map((l) => l.ids.join(' or ')).join(', ')}` : ''}`,
    );
  if (!matches.length) out('nothing yet');
  for (const s of suggestions) out(`suggestion: add ${s.id} to unlock ${s.unlocks.length}: ${s.unlocks.map((c) => c.name).join(', ')}`);
  return 0;
}

// ── main ─────────────────────────────────────────────────────────────────

const commands: Record<string, (args: string[]) => number> = {
  validate: cmdValidate,
  stats: cmdStats,
  ingredient: cmdIngredient,
  cocktail: cmdCocktail,
  name: cmdName,
  stage: cmdStage,
  batch: cmdBatch,
  'can-make': cmdCanMake,
};

const [command, ...rest] = process.argv.slice(2);
if (!command || command === 'help' || command === '--help' || command === '-h') {
  out(HELP);
  process.exit(0);
}
try {
  const run = commands[command];
  if (!run) throw new UsageError(`unknown command "${command}"`);
  process.exitCode = run(rest);
} catch (e) {
  if (e instanceof UsageError || (e as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) {
    process.stderr.write(`error: ${(e as Error).message}\nRun \`npm run cocktail -- help\` for usage.\n`);
    process.exitCode = 2;
  } else throw e;
}
