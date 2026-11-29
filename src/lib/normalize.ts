/**
 * Text normalisation shared by the website and the data CLI.
 * Browser-safe: no Node APIs.
 */

const MARKS = /\p{M}+/gu;
const QUOTES = /[‘’‚‛′`´]/g;

/** Lower-case and strip diacritics one character at a time, so indices still line up with the original string. */
export function foldKeepLength(input: string): string {
  let out = '';
  for (const ch of input.normalize('NFC')) {
    const folded = ch.normalize('NFKD').replace(MARKS, '').toLowerCase();
    // Keep a 1:1 mapping of code units so match ranges can be used to highlight the original.
    out +=
      folded.length === ch.length ? folded : folded.length > 0 ? folded.slice(0, ch.length).padEnd(ch.length, ' ') : ' '.repeat(ch.length);
  }
  return out;
}

/** Aggressive fold used for equality and duplicate checks: lower-case, no diacritics, no punctuation, single spaces. */
export function fold(input: string): string {
  return input
    .normalize('NFKD')
    .replace(MARKS, '')
    .toLowerCase()
    .replace(QUOTES, "'")
    .replace(/&/g, ' and ')
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** `fold` with all whitespace removed. */
export function compact(input: string): string {
  return fold(input).replace(/ /g, '');
}

/** URL-safe kebab-case slug, e.g. `Corpse Reviver #2` → `corpse-reviver-2`. */
export function slugify(input: string): string {
  return fold(input).replace(/ /g, '-');
}

export const isAlnum = (ch: string | undefined): boolean => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
