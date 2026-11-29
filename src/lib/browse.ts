/**
 * A–Z grouping for the browse page. Browser-safe and unit-tested.
 */
import { fold } from './normalize.ts';

export const ALPHABET = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'] as const;
/** Bucket for names that don't start with a letter (e.g. "100 Year Old Cigar"). */
export const OTHER = '#';

/** "Piña Colada" → "P", "VE.N.TO" → "V", "'Ti Punch" → "T", "75" → "#". */
export function initialLetter(name: string): string {
  const first = fold(name).charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : OTHER;
}

/** Groups items by initial letter. Every letter of the alphabet is present (possibly empty), then "#" if used. */
export function groupByLetter<T>(items: readonly T[], name: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>(ALPHABET.map((l) => [l, []]));
  for (const item of items) {
    const letter = initialLetter(name(item));
    const list = groups.get(letter) ?? [];
    list.push(item);
    groups.set(letter, list);
  }
  return groups;
}

/** Text used by the client-side name filter: folded name and aliases. */
export function searchText(name: string, aliases: readonly string[] = []): string {
  return [name, ...aliases].map(fold).join(' | ');
}
