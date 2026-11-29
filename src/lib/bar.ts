/**
 * The user's bar: which ingredients they have and whether pantry staples are assumed.
 * Pure (de)serialisation for the URL (`?have=gin,lemon-juice&staples=0`) and localStorage, so it can be
 * unit-tested; the browser store lives in src/client/state.ts.
 */

export interface Bar {
  /** Canonical ingredient ids, in the order they were added. */
  have: string[];
  /** Treat water, sugar, salt and pepper as owned. */
  assumeStaples: boolean;
}

export const EMPTY_BAR: Bar = { have: [], assumeStaples: true };

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Keeps known, well-formed, unique ids in order. */
export function cleanIds(ids: Iterable<string>, isKnown: (id: string) => boolean): string[] {
  const out: string[] = [];
  for (const raw of ids) {
    const id = raw.trim().toLowerCase();
    if (ID.test(id) && isKnown(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Reads a bar from URL search params, or returns null if the URL says nothing about the bar. */
export function barFromParams(params: URLSearchParams, isKnown: (id: string) => boolean): Bar | null {
  if (!params.has('have') && !params.has('staples')) return null;
  return {
    have: cleanIds((params.get('have') ?? '').split(','), isKnown),
    assumeStaples: params.get('staples') !== '0',
  };
}

/** Writes the bar into URL search params, leaving unrelated params alone and omitting defaults. */
export function barToParams(bar: Bar, params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params);
  if (bar.have.length) next.set('have', bar.have.join(','));
  else next.delete('have');
  if (bar.assumeStaples) next.delete('staples');
  else next.set('staples', '0');
  return next;
}

/** Parses a stored bar, tolerating anything malformed. */
export function barFromStorage(json: string | null, isKnown: (id: string) => boolean): Bar | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as Partial<Bar>;
    if (!value || typeof value !== 'object') return null;
    return {
      have: Array.isArray(value.have) ? cleanIds(value.have.map(String), isKnown) : [],
      assumeStaples: value.assumeStaples !== false,
    };
  } catch {
    return null;
  }
}

export function barToStorage(bar: Bar): string {
  return JSON.stringify({ have: bar.have, assumeStaples: bar.assumeStaples });
}
