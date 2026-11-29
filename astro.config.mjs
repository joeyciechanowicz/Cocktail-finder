// @ts-check
import { defineConfig } from 'astro/config';

/**
 * Host-agnostic build (PLAN.md §10). Nothing here is specific to one host:
 *   GitHub Pages:     SITE_URL=https://<user>.github.io  BASE_PATH=/Cocktail-finder
 *   Cloudflare Pages: SITE_URL=https://<project>.pages.dev  (BASE_PATH unset → "/")
 * Every internal link goes through `url()` in src/site/url.ts, which respects the base path.
 */
const site = process.env.SITE_URL || undefined;
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  site,
  base,
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  // Prefetch linked pages on hover/focus for near-instant navigation; plain <a> links still work without JS.
  prefetch: {
    defaultStrategy: 'hover',
  },
});
