// Sort for the favorites page (/cont/favorite), same pattern as src/lib/alerts/list.ts: pure, server-rendered links.
import { priceSince } from "@/lib/account/price-since";

export const FAVORITE_SORTS = ["recente", "scaderi", "pret", "produs"] as const;
export type FavoriteSort = (typeof FAVORITE_SORTS)[number];

export type ListedFavorite = {
  price_at_add: number | null;
  product: { title: string; min_price: number | string | null };
};

export function parseFavoriteSort(v: string | string[] | undefined): FavoriteSort {
  const s = Array.isArray(v) ? v[0] : v;
  return (FAVORITE_SORTS as readonly string[]).includes(s ?? "") ? (s as FavoriteSort) : "recente";
}

const current = (f: ListedFavorite) => (f.product.min_price === null ? null : Number(f.product.min_price));

/** Signed relative change since added (negative = cheaper now); null when unknown. */
export function changeSinceAdded(f: ListedFavorite): number | null {
  const s = priceSince(f.price_at_add, current(f));
  if (!s) return null;
  return s.dir === "down" ? -s.amount / (f.price_at_add as number) : s.dir === "up" ? s.amount / (f.price_at_add as number) : 0;
}

const byKey = <T>(xs: { a: T; i: number }[], key: (a: T) => number | null) =>
  xs.sort((x, y) => {
    const kx = key(x.a);
    const ky = key(y.a);
    if (kx === null && ky === null) return x.i - y.i;
    if (kx === null) return 1;
    if (ky === null) return -1;
    return kx - ky || x.i - y.i;
  });

/**
 * Sorts a copy. "recente": input order (newest added first). "scaderi": biggest drop since added first, unknown
 * changes last. "pret": lowest current price first, products without offers last. "produs": title, ro collation.
 */
export function sortFavorites<T extends ListedFavorite>(items: T[], s: FavoriteSort): T[] {
  const indexed = items.map((a, i) => ({ a, i }));
  if (s === "scaderi") byKey(indexed, changeSinceAdded);
  else if (s === "pret") byKey(indexed, current);
  else if (s === "produs") {
    const coll = new Intl.Collator("ro", { sensitivity: "base", numeric: true });
    indexed.sort((x, y) => coll.compare(x.a.product.title, y.a.product.title) || x.i - y.i);
  }
  return indexed.map((x) => x.a);
}

export const favoritesHref = (s: FavoriteSort) => (s === "recente" ? "/cont/favorite" : `/cont/favorite?ordine=${s}`);
