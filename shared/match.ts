// Small text-matching helpers used for names, items and the offline assistant.

export function norm(s: string): string {
  return s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function tokens(s: string): string[] {
  return norm(s).split(" ").filter(Boolean);
}

function trigrams(s: string): Set<string> {
  const t = `  ${norm(s)} `;
  const out = new Set<string>();
  for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3));
  return out;
}

/** Character-trigram Dice similarity, 0..1. Tolerant of typos and receipt abbreviations. */
export function similarity(a: string, b: string): number {
  const A = trigrams(a), B = trigrams(b);
  if (A.size === 0 || B.size === 0) return 0;
  let hit = 0;
  for (const g of A) if (B.has(g)) hit++;
  return (2 * hit) / (A.size + B.size);
}

/** Is `abbr` a plausible abbreviation of `word`? ("bnna" ~ "banana", "mlk" ~ "milk") */
export function isAbbrev(abbr: string, word: string): boolean {
  if (abbr.length < 2 || abbr.length * 2.5 < word.length || abbr[0] !== word[0]) return false;
  let j = 0;
  for (const ch of abbr) {
    j = word.indexOf(ch, j);
    if (j === -1) return false;
    j++;
  }
  return true;
}

export interface Candidate<T> { value: T; score: number }

/** Rank `items` against a free-text query using token overlap + trigram similarity. */
export function rank<T>(query: string, items: T[], text: (t: T) => string): Candidate<T>[] {
  const q = tokens(query);
  return items
    .map((value) => {
      const target = text(value);
      const tt = tokens(target);
      let overlap = 0;
      for (const w of q) {
        if (tt.some((t) => t === w || (w.length >= 3 && (t.startsWith(w) || w.startsWith(t) && t.length >= 3)) || isAbbrev(t, w))) overlap++;
      }
      const tokenScore = q.length ? overlap / q.length : 0;
      return { value, score: 0.65 * tokenScore + 0.35 * similarity(query, target) };
    })
    .sort((a, b) => b.score - a.score);
}
