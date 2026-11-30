/**
 * The explorer dataset as a static JSON file (`/explorer-data.json`). The explorer page embeds the same data
 * inline; other pages (recipes, A–Z, 404) fetch this only when the visitor has a saved bar, and the browser
 * caches it across pages.
 */
import type { APIRoute } from 'astro';
import { explorerData } from '../site/explorer-data.ts';

export const GET: APIRoute = () =>
  new Response(JSON.stringify(explorerData()), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
