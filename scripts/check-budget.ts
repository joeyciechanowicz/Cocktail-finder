/**
 * Size budget for the built site (dist/): gzipped JavaScript, CSS and HTML per page, following each page's
 * module imports. Fails if a page goes over budget, so a heavy dependency or an accidental import of
 * build-time code (zod, the full dataset) into the browser can't slip in unnoticed.
 *
 * Run after `npm run build`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from './lib/data.ts';

const DIST = join(ROOT, 'dist');
const KB = 1024;

interface Budget {
  js: number;
  css: number;
  html: number;
}

/** Budgets in gzipped bytes, by page. The explorer is the only JS-heavy page. */
const BUDGETS: Array<{ match: (page: string) => boolean; label: string; budget: Budget }> = [
  { label: 'explorer', match: (p) => p === 'index.html', budget: { js: 15 * KB, css: 8 * KB, html: 16 * KB } },
  { label: 'A–Z', match: (p) => p === 'cocktails/index.html', budget: { js: 8 * KB, css: 8 * KB, html: 12 * KB } },
  { label: 'other pages', match: () => true, budget: { js: 8 * KB, css: 8 * KB, html: 6 * KB } },
];
const DATA_BUDGET = 10 * KB;

const gz = (content: string | Buffer) => gzipSync(content, { level: 9 }).length;
const fmt = (bytes: number) => `${(bytes / KB).toFixed(1)} KB`;

function* htmlFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* htmlFiles(path);
    else if (name.endsWith('.html')) yield path;
  }
}

/** Maps a root-relative URL from the HTML (with base path) to a file in dist/. */
function fileFor(url: string, base: string): string | null {
  const path = url.split(/[?#]/)[0]!;
  if (!path.startsWith(base)) return null;
  const file = join(DIST, path.slice(base.length));
  return existsSync(file) ? file : null;
}

/** A JS file plus everything it statically imports (relative imports only, as Vite emits). */
function jsGraph(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  const code = readFileSync(entry, 'utf8');
  for (const [, spec] of code.matchAll(/(?:import|from)\s*["'](\.{1,2}\/[^"']+)["']/g)) {
    const dep = resolve(dirname(entry), spec!);
    if (existsSync(dep)) jsGraph(dep, seen);
  }
  return seen;
}

if (!existsSync(DIST)) {
  console.error('dist/ not found: run `npm run build` first.');
  process.exit(2);
}

const base = `/${(process.env.BASE_PATH ?? '/').replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');
const failures: string[] = [];
const rows: string[] = [];
const totals = new Map<string, { pages: number; worst: Record<keyof Budget, number> }>();

for (const file of htmlFiles(DIST)) {
  const page = relative(DIST, file);
  const html = readFileSync(file, 'utf8');
  const jsFiles = new Set<string>();
  const inlineJs: string[] = [];
  let css = 0;

  for (const [, src] of html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) {
    const f = fileFor(src!, base);
    if (f) for (const dep of jsGraph(f)) jsFiles.add(dep);
  }
  for (const [, attrs, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\ssrc=/.test(attrs!) || /type="application\/(ld\+)?json"/.test(attrs!)) continue;
    inlineJs.push(body!);
  }
  for (const [, href] of html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"/g)) {
    const f = fileFor(href!, base);
    if (f) css += gz(readFileSync(f));
  }
  for (const [, body] of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) css += gz(body!);

  // Inline JSON (explorer data, JSON-LD) is data, not code: it is counted in the HTML size instead.
  const js = [...jsFiles].reduce((sum, f) => sum + gz(readFileSync(f)), 0) + (inlineJs.length ? gz(inlineJs.join('\n')) : 0);
  const sizes = { js, css, html: gz(html) };
  const { label, budget } = BUDGETS.find((b) => b.match(page))!;

  for (const key of ['js', 'css', 'html'] as const) {
    if (sizes[key] > budget[key]) failures.push(`${page}: ${key} ${fmt(sizes[key])} > budget ${fmt(budget[key])}`);
  }
  const t = totals.get(label) ?? { pages: 0, worst: { js: 0, css: 0, html: 0 } };
  t.pages++;
  for (const key of ['js', 'css', 'html'] as const) t.worst[key] = Math.max(t.worst[key], sizes[key]);
  totals.set(label, t);
}

for (const [label, { pages, worst }] of totals) {
  const { budget } = BUDGETS.find((b) => b.label === label)!;
  rows.push(
    `${label.padEnd(12)} ${String(pages).padStart(3)} page(s)  largest JS ${fmt(worst.js).padStart(8)} / ${fmt(budget.js)}   CSS ${fmt(worst.css).padStart(8)} / ${fmt(budget.css)}   HTML ${fmt(worst.html).padStart(8)} / ${fmt(budget.html)}`,
  );
}

const dataFile = join(DIST, 'explorer-data.json');
if (existsSync(dataFile)) {
  const size = gz(readFileSync(dataFile));
  rows.push(`explorer-data.json        ${fmt(size).padStart(8)} / ${fmt(DATA_BUDGET)} (gzipped)`);
  if (size > DATA_BUDGET) failures.push(`explorer-data.json: ${fmt(size)} > budget ${fmt(DATA_BUDGET)}`);
}

console.log(`Size budget (gzipped, per page including imported modules):\n${rows.join('\n')}`);
if (failures.length) {
  console.error(`\nOver budget:\n${failures.join('\n')}`);
  process.exit(1);
}
console.log('\nAll pages within budget.');
