import { routing, type Locale } from "@/i18n/routing";
import { catalogClient, getCategoryTree } from "@/lib/catalog/queries";
import { categoryName } from "@/lib/catalog/names";
import {
  SUGGEST_PRODUCTS,
  matchCategories,
  parseSuggestQuery,
  type Suggestions,
} from "@/lib/search/suggest";

// Search-as-you-type for the header search box. Public catalog data only (anon client, RLS), no personal data, no
// logging of the query. Same matching as the search page (search_products, relevance order).
export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "public, max-age=60, s-maxage=60",
  "X-Robots-Tag": "noindex",
};

// The category tree changes rarely; keep it for a minute per server process instead of one RPC per keystroke.
const TREE_TTL_MS = 60_000;
let treeCache: { at: number; tree: Awaited<ReturnType<typeof getCategoryTree>> } | null = null;
async function categoryTree() {
  if (treeCache && Date.now() - treeCache.at < TREE_TTL_MS) return treeCache.tree;
  const tree = await getCategoryTree();
  treeCache = { at: Date.now(), tree };
  return tree;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = parseSuggestQuery(url.searchParams.get("q"));
  const localeRaw = url.searchParams.get("locale");
  const locale: Locale = (routing.locales as readonly string[]).includes(localeRaw ?? "") ? (localeRaw as Locale) : "ro";
  const empty: Suggestions = { q: q ?? "", total: 0, products: [], categories: [] };
  if (q === null) return Response.json(empty, { headers: HEADERS });

  try {
    const [res, tree] = await Promise.all([
      catalogClient().rpc("search_products", { p_query: q, p_sort: "relevance", p_limit: SUGGEST_PRODUCTS, p_offset: 0 }),
      categoryTree(),
    ]);
    if (res.error) throw new Error(res.error.message);
    const rows = res.data ?? [];
    const body: Suggestions = {
      q,
      total: rows.length ? Number(rows[0].total_count) : 0,
      products: rows.map((r) => ({
        slug: r.slug,
        title: r.title,
        minPrice: r.min_price === null ? null : Number(r.min_price),
      })),
      categories: matchCategories(tree, q, (c) => categoryName(c, locale)),
    };
    return Response.json(body, { headers: HEADERS });
  } catch {
    // Suggestions are optional: the form still submits to /cautare.
    return Response.json(empty, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
