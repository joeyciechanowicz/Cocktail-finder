/**
 * Small fuzzy matcher for ingredient and cocktail names.
 * The catalogues are tiny (a few hundred strings), so a straightforward tiered scorer is fast enough
 * to run on every keystroke and is easier to reason about than a general-purpose library.
 */
import { compact, foldKeepLength, isAlnum } from './normalize.ts';

export interface Searchable {
  id: string;
  name: string;
  aliases?: readonly string[] | undefined;
  /** Popularity used to break ties (e.g. number of cocktails that use an ingredient). */
  weight?: number | undefined;
}

/** Lower is better. */
export const Tier = {
  Exact: 0,
  Prefix: 1,
  WordPrefix: 2,
  Substring: 3,
  Subsequence: 4,
  Typo: 5,
} as const;
export type Tier = (typeof Tier)[keyof typeof Tier];

export interface FuzzyMatch<T extends Searchable> {
  item: T;
  tier: Tier;
  /** The string that matched: the item's name or one of its aliases. */
  matched: string;
  matchedAlias: boolean;
  /** Character ranges `[start, end)` within `matched` to highlight. */
  ranges: Array<[number, number]>;
  /** Edit distance for typo matches, else 0. */
  distance: number;
}

export interface FuzzyOptions {
  limit?: number;
  exclude?: ReadonlySet<string>;
}

const words = (folded: string): Array<{ start: number; text: string }> => {
  const out: Array<{ start: number; text: string }> = [];
  let i = 0;
  while (i < folded.length) {
    while (i < folded.length && !isAlnum(folded[i])) i++;
    const start = i;
    while (i < folded.length && isAlnum(folded[i])) i++;
    if (i > start) out.push({ start, text: folded.slice(start, i) });
  }
  return out;
};

/** Optimal string alignment distance (Damerau-Levenshtein with adjacent transpositions), with an early exit. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i < rows; i++) {
    let rowMin = Infinity;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length]![b.length]!;
}

const allowedTypos = (len: number): number => (len >= 8 ? 2 : len >= 4 ? 1 : 0);

interface StringMatch {
  tier: Tier;
  ranges: Array<[number, number]>;
  distance: number;
}

/** Match a folded query against one candidate string. Returns null if it doesn't match at all. */
export function matchString(query: string, candidate: string): StringMatch | null {
  const q = foldKeepLength(query).trim().replace(/\s+/g, ' ');
  if (!q) return null;
  const t = foldKeepLength(candidate);

  if (compact(q) === compact(t)) return { tier: Tier.Exact, ranges: [[0, candidate.length]], distance: 0 };
  if (t.startsWith(q)) return { tier: Tier.Prefix, ranges: [[0, q.length]], distance: 0 };

  const candidateWords = words(t);
  const queryWords = words(q);

  // Every query word is a prefix of a candidate word, in order ("cre cass" → "Crème de Cassis").
  if (queryWords.length > 0) {
    const ranges: Array<[number, number]> = [];
    let w = 0;
    for (const qw of queryWords) {
      while (w < candidateWords.length && !candidateWords[w]!.text.startsWith(qw.text)) w++;
      if (w === candidateWords.length) break;
      ranges.push([candidateWords[w]!.start, candidateWords[w]!.start + qw.text.length]);
      w++;
    }
    if (ranges.length === queryWords.length) return { tier: Tier.WordPrefix, ranges, distance: 0 };
  }

  const at = t.indexOf(q);
  if (at >= 0 && q.length >= 2) return { tier: Tier.Substring, ranges: [[at, at + q.length]], distance: 0 };

  // Subsequence ("cntru" → "Cointreau"): must start at a word boundary and be at least 4 characters, because
  // shorter ones match almost anything ("gin" → "Grenadine").
  const qc = q.replace(/[^\p{L}\p{N}]/gu, '');
  if (qc.length >= 4) {
    for (const start of candidateWords) {
      if (start.text[0] !== qc[0]) continue;
      const ranges: Array<[number, number]> = [];
      let qi = 0;
      for (let i = start.start; i < t.length && qi < qc.length; i++) {
        if (t[i] === qc[qi]) {
          const last = ranges.at(-1);
          if (last && last[1] === i) last[1] = i + 1;
          else ranges.push([i, i + 1]);
          qi++;
        }
      }
      if (qi === qc.length) return { tier: Tier.Subsequence, ranges, distance: 0 };
    }
  }

  // Typos: compare against each word, against word prefixes of similar length (typing in progress),
  // and against the whole compacted candidate (for multi-word queries).
  const max = allowedTypos(qc.length);
  if (max > 0) {
    let best: StringMatch | null = null;
    const consider = (distance: number, range: [number, number]) => {
      if (distance <= max && (!best || distance < best.distance)) best = { tier: Tier.Typo, ranges: [range], distance };
    };
    if (queryWords.length === 1) {
      for (const cw of candidateWords) {
        consider(editDistance(qc, cw.text, max), [cw.start, cw.start + cw.text.length]);
        if (cw.text.length > qc.length) {
          const prefix = cw.text.slice(0, qc.length);
          consider(editDistance(qc, prefix, max), [cw.start, cw.start + qc.length]);
        }
      }
    }
    consider(editDistance(qc, compact(t), max), [0, candidate.length]);
    if (best) return best;
  }
  return null;
}

export function fuzzySearch<T extends Searchable>(query: string, items: readonly T[], options: FuzzyOptions = {}): FuzzyMatch<T>[] {
  const { limit = 8, exclude } = options;
  const results: FuzzyMatch<T>[] = [];
  for (const item of items) {
    if (exclude?.has(item.id)) continue;
    let best: FuzzyMatch<T> | null = null;
    const candidates: Array<[string, boolean]> = [[item.name, false], ...(item.aliases ?? []).map((a): [string, boolean] => [a, true])];
    for (const [candidate, isAlias] of candidates) {
      const m = matchString(query, candidate);
      if (!m) continue;
      if (!best || m.tier < best.tier || (m.tier === best.tier && m.distance < best.distance)) {
        best = { item, tier: m.tier, matched: candidate, matchedAlias: isAlias, ranges: m.ranges, distance: m.distance };
      }
    }
    if (best) results.push(best);
  }
  results.sort(
    (a, b) =>
      a.tier - b.tier ||
      a.distance - b.distance ||
      Number(a.matchedAlias) - Number(b.matchedAlias) ||
      (b.item.weight ?? 0) - (a.item.weight ?? 0) ||
      a.item.name.length - b.item.name.length ||
      a.item.name.localeCompare(b.item.name),
  );
  return results.slice(0, limit);
}
