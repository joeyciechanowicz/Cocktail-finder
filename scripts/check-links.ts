/**
 * Checks every internal link and asset reference in the built site (dist/) resolves to a real file,
 * honouring BASE_PATH. Catches hard-coded paths that would break on GitHub Pages' sub-path but not on a
 * root-hosted preview (or vice versa). Run after `npm run build` with the same BASE_PATH.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT } from './lib/data.ts';

const DIST = join(ROOT, 'dist');
const base = `/${(process.env.BASE_PATH ?? '/').replace(/^\/+|\/+$/g, '')}`.replace(/^\/$/, '');

function* htmlFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* htmlFiles(path);
    else if (name.endsWith('.html')) yield path;
  }
}

function resolveTarget(href: string): string | null {
  const path = decodeURIComponent(href.split(/[?#]/)[0]!);
  if (base && path !== base && !path.startsWith(`${base}/`)) return null;
  const local = join(DIST, path.slice(base.length));
  if (existsSync(local) && statSync(local).isFile()) return local;
  if (existsSync(join(local, 'index.html'))) return join(local, 'index.html');
  return null;
}

if (!existsSync(DIST)) {
  console.error('dist/ not found: run `npm run build` first.');
  process.exit(2);
}

const broken: string[] = [];
let checked = 0;
for (const file of htmlFiles(DIST)) {
  const html = readFileSync(file, 'utf8');
  for (const [, attr, value] of html.matchAll(/\s(href|src)="([^"]*)"/g)) {
    if (!value || value.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(value) || value.startsWith('//')) continue;
    checked++;
    if (!value.startsWith('/')) {
      broken.push(`${relative(DIST, file)}: relative ${attr}="${value}" (use url()/asset() so the base path is applied)`);
    } else if (!resolveTarget(value)) {
      broken.push(`${relative(DIST, file)}: ${attr}="${value}" does not resolve${base ? ` under base ${base}` : ''}`);
    }
  }
}

if (broken.length) {
  console.error(broken.join('\n'));
  console.error(`\n${broken.length} broken of ${checked} internal links.`);
  process.exit(1);
}
console.log(`All ${checked} internal links resolve${base ? ` under base ${base}` : ''}.`);
