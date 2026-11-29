/**
 * Build an internal URL that respects the configured base path (`BASE_PATH`), so the same build
 * works at `/` (Cloudflare Pages) and at `/Cocktail-finder/` (GitHub Pages).
 *
 *   url()                     → "/Cocktail-finder/"
 *   url('cocktails')          → "/Cocktail-finder/cocktails/"
 *   url('cocktails', 'negroni') → "/Cocktail-finder/cocktails/negroni/"
 */
export function url(...segments: string[]): string {
  const base = import.meta.env.BASE_URL.replace(/\/+$/, '');
  const path = segments
    .flatMap((s) => s.split('/'))
    .filter(Boolean)
    .map((s) => encodeURIComponent(decodeURIComponent(s)))
    .join('/');
  return `${base}/${path ? `${path}/` : ''}`;
}

/** URL for a file in `public/` (no trailing slash). */
export function asset(path: string): string {
  return `${import.meta.env.BASE_URL.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}
