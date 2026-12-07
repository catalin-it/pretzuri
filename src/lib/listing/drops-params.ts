// URL parameters of the /reduceri page (price drops). Pure, unit-tested.
import type { RawParams } from "./params";

export const DROP_SORTS = ["newest", "percent", "price_asc"] as const;
export type DropSort = (typeof DROP_SORTS)[number];
export const DROPS_PAGE_SIZE = 24;
const MAX_PAGE = 200;

export type DropsParams = { sort: DropSort; category: string | null; page: number };

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function parseDropsParams(raw: RawParams): DropsParams {
  const sortRaw = first(raw.sort);
  const sort = (DROP_SORTS as readonly string[]).includes(sortRaw ?? "") ? (sortRaw as DropSort) : "newest";
  // Category paths are lowercase slug segments joined by "/" (categories_set_path trigger).
  const catRaw = first(raw.categorie)?.trim().toLowerCase() ?? "";
  const category = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/.test(catRaw) && catRaw.length <= 200 ? catRaw : null;
  const pageNum = Number.parseInt(first(raw.pagina) ?? "", 10);
  const page = Number.isFinite(pageNum) && pageNum >= 1 ? Math.min(pageNum, MAX_PAGE) : 1;
  return { sort, category, page };
}

export function dropsQueryString(p: DropsParams): string {
  const q = new URLSearchParams();
  if (p.category) q.set("categorie", p.category);
  if (p.sort !== "newest") q.set("sort", p.sort);
  if (p.page > 1) q.set("pagina", String(p.page));
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function dropsTotalPages(total: number): number {
  return Math.max(1, Math.ceil(total / DROPS_PAGE_SIZE));
}
