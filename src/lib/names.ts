/**
 * Deterministic checks for cocktail and ingredient names, so every ingestion run applies the same casing
 * and punctuation rules (docs/data-style-guide.md §2).
 */

/** Words kept lower-case unless they start the name. */
export const MINOR_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'but',
  'by',
  'de',
  'del',
  'des',
  'di',
  'du',
  'en',
  'for',
  'from',
  'in',
  'into',
  'n',
  'nor',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
  'y',
]);

const capitaliseFirstLetter = (word: string): string => {
  const i = word.search(/\p{L}/u);
  return i < 0 ? word : word.slice(0, i) + word[i]!.toUpperCase() + word.slice(i + 1);
};

const fixWord = (word: string, isFirst: boolean): string => {
  // Hyphenated words are cased part by part: "mai-tai" → "Mai-Tai".
  if (word.includes('-'))
    return word
      .split('-')
      .map((part, i) => fixWord(part, isFirst && i === 0))
      .join('-');
  const letters = word.replace(/[^\p{L}]/gu, '');
  if (!letters) return word;
  // Abbreviations with dots (VE.N.TO) and words with internal capitals (McKinley) are left alone.
  if (word.includes('.')) return word;
  const isAllCaps = letters.length >= 2 && letters === letters.toUpperCase();
  const lower = word.toLowerCase();
  if (!isFirst && MINOR_WORDS.has(lower.replace(/[^\p{L}]/gu, ''))) return lower;
  if (isAllCaps) return capitaliseFirstLetter(lower);
  return capitaliseFirstLetter(word);
};

/** Title Case as used for cocktail names, ingredient names and labels. */
export function toTitleCase(name: string): string {
  return name
    .split(' ')
    .map((w, i) => fixWord(w, i === 0))
    .join(' ');
}

export interface NameIssue {
  level: 'error' | 'warning';
  message: string;
  suggestion?: string;
}

export function lintName(name: string): NameIssue[] {
  const issues: NameIssue[] = [];
  if (name !== name.trim()) issues.push({ level: 'error', message: 'has leading or trailing whitespace', suggestion: name.trim() });
  if (/\s{2,}/.test(name)) issues.push({ level: 'error', message: 'has repeated whitespace', suggestion: name.replace(/\s+/g, ' ') });
  if (/[‘’‚‛′`´“”]/.test(name)) {
    issues.push({
      level: 'error',
      message: "uses typographic quotes; use a plain apostrophe (') instead",
      suggestion: name.replace(/[‘’‚‛′`´]/g, "'").replace(/[“”]/g, '"'),
    });
  }
  if (name.normalize('NFC') !== name)
    issues.push({ level: 'error', message: 'is not Unicode NFC-normalised', suggestion: name.normalize('NFC') });
  if (/[\p{Cc}\p{Cf}]/u.test(name)) issues.push({ level: 'error', message: 'contains control or invisible characters' });
  const cleaned = name
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[‘’‚‛′`´]/g, "'")
    .normalize('NFC');
  const titled = toTitleCase(cleaned);
  if (titled !== cleaned) issues.push({ level: 'warning', message: 'is not in Title Case', suggestion: titled });
  return issues;
}
