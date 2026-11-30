/**
 * sitemap.xml for search engines: the explorer, the A–Z and every recipe page.
 * URLs are absolute when SITE_URL is set (as in the deploy workflow).
 */
import type { APIRoute } from 'astro';
import { cocktails } from '../site/data.ts';
import { url } from '../site/url.ts';

export const GET: APIRoute = ({ site }) => {
  const origin = site ?? new URL('http://localhost/');
  const paths = [url(), url('cocktails'), ...cocktails.map((c) => url('cocktails', c.slug))];
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${new URL(p, origin).href}</loc></url>`).join('\n')}
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
