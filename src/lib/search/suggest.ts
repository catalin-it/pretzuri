// Search-as-you-type helpers (pure, unit-tested). Used by /api/search/suggest and the search box combobox.
import { stripControlChars } from "@/lib/listing/params";

export const SUGGEST_MIN = 2;
export const SUGGEST_MAX = 120; // same as the input's maxLength
export const SUGGEST_PRODUCTS = 6;
export const SUGGEST_CATEGORIES = 3;

export type Suggestions = {
  q: string;
  total: number;
  products: { slug: string; title: string; minPrice: number | null }[];
  categories: { path: string; name: string }[];
};

/** Trimmed, single-spaced query, or null when it is too short / too long to suggest for. */
export function parseSuggestQuery(raw: string | null | undefined): string | null {
  const q = stripControlChars(raw ?? "").replace(/\s+/g, " ").trim();
  if ([...q].length < SUGGEST_MIN || q.length > SUGGEST_MAX) return null;
  return q;
}

/** Lowercase, without diacritics (ș -> s, ă -> a), for accent-insensitive matching. */
export function foldText(s: string): string {
  return s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();
}

function words(s: string): string[] {
  return foldText(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** Categories whose name has every query word as a word prefix (e.g. "tel mob" -> "Telefoane mobile"). */
export function matchCategories<T extends { path: string; depth: number }>(
  categories: readonly T[],
  q: string,
  name: (c: T) => string,
  limit = SUGGEST_CATEGORIES,
): { path: string; name: string }[] {
  const qw = words(q);
  if (qw.length === 0) return [];
  return categories
    .map((c) => ({ c, n: name(c) }))
    .filter(({ n }) => {
      const nw = words(n);
      return qw.every((w) => nw.some((x) => x.startsWith(w)));
    })
    .sort((a, b) => a.c.depth - b.c.depth || a.n.localeCompare(b.n))
    .slice(0, limit)
    .map(({ c, n }) => ({ path: c.path, name: n }));
}

/** Index of the next option for ArrowDown (+1) / ArrowUp (-1); -1 means "back in the input". */
export function moveActive(current: number, delta: 1 | -1, count: number): number {
  if (count === 0) return -1;
  const next = current + delta;
  if (next >= count) return -1;
  if (next < -1) return count - 1;
  return next;
}
