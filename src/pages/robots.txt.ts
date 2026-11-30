/**
 * robots.txt: allow everything and point at the sitemap (absolute when SITE_URL is set).
 * On GitHub Pages project sites this lives under the sub-path, so crawlers won't read it from the domain
 * root; it starts working as-is when the site moves to its own domain (e.g. Cloudflare Pages).
 */
import type { APIRoute } from 'astro';
import { asset } from '../site/url.ts';

export const GET: APIRoute = ({ site }) => {
  const sitemap = site ? `Sitemap: ${new URL(asset('sitemap.xml'), site).href}\n` : '';
  return new Response(`User-agent: *\nAllow: /\n${sitemap}`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
