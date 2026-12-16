import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { getServerCatalogUrl, getSupabaseEnv } from "@/lib/supabase/env";
import { type ListingParams, toSearchArgs } from "@/lib/listing/params";
import { DROPS_PAGE_SIZE, type DropSort } from "@/lib/listing/drops-params";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

/**
 * Public catalog reads (same for every visitor): cookie-less anon client, RLS applies.
 * All functions are wrapped in React `cache()` so a page and its metadata share one query per request.
 */
const anon = cache(() =>
  createSupabaseClient<Database>(getServerCatalogUrl(), getSupabaseEnv().anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }),
);

export function catalogClient() {
  return anon();
}

function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export type CategoryNode = Database["public"]["Functions"]["category_tree"]["Returns"][number];

/**
 * The tree with product counts per category. category_tree() counts every categorized product (~1 s with 600k
 * products) and product/category pages call it on each render, so the result is cached across requests for 10 min
 * (public data, no request input; Cache Components are not enabled, hence unstable_cache).
 */
const categoryTreeCached = unstable_cache(
  async (): Promise<CategoryNode[]> => check(await anon().rpc("category_tree"), "category_tree") ?? [],
  ["category-tree"],
  { revalidate: 600 },
);
export const getCategoryTree = cache(() => categoryTreeCached());

/** Root categories for the header (cheap: no counts). Never throws: the header must render even if the DB is down. */
export const getRootCategories = cache(async () => {
  try {
    const res = await anon()
      .from("categories")
      .select("id, slug, path, name_ro, name_en")
      .eq("depth", 0)
      .order("sort_order");
    return res.data ?? [];
  } catch {
    return [];
  }
});

export type ListingItem = Database["public"]["Functions"]["search_products"]["Returns"][number];

export type Facets = {
  total: number;
  price: { min: number | null; max: number | null };
  brands: { id: number; name: string; count: number }[];
  merchants: { id: number; name: string; count: number }[];
  /** Products of the unfiltered set with an offer in stock / with free shipping. */
  inStock: number;
  freeShipping: number;
  specs: Record<string, { value: Json; count: number }[]>;
};

/**
 * Count a search text that found nothing (migration 0049: aggregate per day, texts that look like personal data are
 * dropped in the database). Best effort: never throws, so a failure cannot break the search page.
 */
export async function recordSearchMiss(query: string): Promise<void> {
  try {
    const { error } = await anon().rpc("record_search_miss", { p_query: query });
    if (error) console.error("record_search_miss failed", error.code ?? "");
  } catch {
    // ignore
  }
}

export const searchListing = cache(
  async (params: ListingParams, categoryPath: string | null): Promise<{ items: ListingItem[]; total: number; facets: Facets }> => {
    const [items, facets] = await Promise.all([
      anon().rpc("search_products", toSearchArgs(params, categoryPath) as never),
      anon().rpc("search_facets", { p_query: params.q || undefined, p_category_path: categoryPath ?? undefined }),
    ]);
    const rows = check(items, "search_products") ?? [];
    const f = (check(facets, "search_facets") ?? {}) as Partial<Facets>;
    let total = rows.length ? Number(rows[0].total_count) : 0;
    // Past the last page the RPC returns no rows (and so no total): ask page 1 for the total so the caller can
    // redirect to the last real page instead of showing "no results".
    if (!rows.length && params.page > 1) {
      const firstPage = await anon().rpc("search_products", toSearchArgs({ ...params, page: 1 }, categoryPath) as never);
      const r = check(firstPage, "search_products") ?? [];
      total = r.length ? Number(r[0].total_count) : 0;
    }
    return {
      items: rows,
      total,
      facets: {
        total: Number(f.total ?? 0),
        price: { min: f.price?.min ?? null, max: f.price?.max ?? null },
        brands: f.brands ?? [],
        inStock: Number((f as { in_stock?: number }).in_stock ?? 0),
        freeShipping: Number((f as { free_shipping?: number }).free_shipping ?? 0),
        merchants: f.merchants ?? [],
        specs: f.specs ?? {},
      },
    };
  },
);

const PRODUCT_COLUMNS =
  "id, slug, title, description, specs, image_path, min_price, max_price, offer_count, gtins, updated_at, brand:brands(id, name, slug), category:categories(id, path, name_ro, name_en)";

export const getProductBySlug = cache(async (slug: string) => {
  const res = await anon().from("products").select(PRODUCT_COLUMNS).eq("slug", slug).maybeSingle();
  return check(res, "product");
});

export type ProductDetail = NonNullable<Awaited<ReturnType<typeof getProductBySlug>>>;

/** Slug of the product an old slug now points to (merged/renamed products), or null. */
export const getRedirectTarget = cache(async (oldSlug: string): Promise<string | null> => {
  const res = await anon()
    .from("product_redirects")
    .select("product:products(slug)")
    .eq("old_slug", oldSlug)
    .maybeSingle();
  const row = check(res, "product_redirects") as { product: { slug: string } | null } | null;
  return row?.product?.slug ?? null;
});

export type OfferRow = Database["public"]["Functions"]["product_offers"]["Returns"][number];

/** Offers in the official ranking order (never re-sorted in the UI). */
export const getProductOffers = cache(async (productId: number): Promise<OfferRow[]> => {
  return check(await anon().rpc("product_offers", { p_product_id: productId }), "product_offers") ?? [];
});

export const getProductLowest30d = cache(async (productId: number): Promise<number | null> => {
  const v = check(await anon().rpc("product_lowest_30d", { p_product_id: productId }), "product_lowest_30d");
  return v === null || v === undefined ? null : Number(v);
});

// Full history (price_history stores one row per change only, so this stays small); capped at 5 years.
export const getPriceHistory = cache(async (productId: number, days = 1830) => {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  // PostgREST caps each response at PGRST_DB_MAX_ROWS (1000): read in pages, newest first (so a
  // cap drops the oldest rows, not the recent ones), up to 20k rows, then return them oldest first.
  const rows = await fetchAllRows(
    (from, to) =>
      anon()
        .from("price_history")
        .select("offer_id, price, recorded_at")
        .eq("product_id", productId)
        .gte("recorded_at", since)
        .order("recorded_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    { max: 20_000 },
  ).catch((e: Error) => {
    throw new Error(`price_history: ${e.message}`);
  });
  return rows.reverse();
});

export const getProductsBySlugs = cache(async (slugs: string[]) => {
  if (!slugs.length) return [];
  const res = await anon().from("products").select(PRODUCT_COLUMNS).in("slug", slugs);
  const rows = check(res, "products") ?? [];
  return slugs.map((s) => rows.find((r) => r.slug === s)).filter((r): r is NonNullable<typeof r> => !!r);
});

export const getMerchantBySlug = cache(async (slug: string) => {
  const res = await anon()
    .from("merchants")
    .select("id, slug, name, website, description, has_affiliate, affiliate_network, rating_avg, rating_count, shipping_info")
    .eq("slug", slug)
    .maybeSingle();
  return check(res, "merchant");
});

export const getMerchantOfferCount = cache(async (merchantId: number): Promise<number> => {
  const res = await anon()
    .from("offers")
    .select("id", { count: "exact", head: true })
    .eq("merchant_id", merchantId)
    .eq("is_active", true);
  if (res.error) throw new Error(`offers count: ${res.error.message}`);
  return res.count ?? 0;
});

export type MerchantShipping = Database["public"]["Functions"]["merchant_shipping_stats"]["Returns"][number];

/** Delivery facts from the shop's active offers (RPC merchant_shipping_stats, migration 0043). */
export const getMerchantShippingStats = cache(async (merchantId: number): Promise<MerchantShipping | null> => {
  const rows = check(await anon().rpc("merchant_shipping_stats", { p_merchant_id: merchantId }), "merchant_shipping_stats");
  return rows?.[0] ?? null;
});

export const getApprovedReviews = cache(async (merchantId: number) => {
  const res = await anon()
    .from("reviews")
    .select("id, rating, title, body, created_at")
    .eq("merchant_id", merchantId)
    .eq("status", "approved")
    .order("created_at", { ascending: false })
    .limit(50);
  return check(res, "reviews") ?? [];
});

export type PriceDrop = {
  offerId: number;
  price: number;
  lowest30d: number;
  historyDays: number;
  /** Start of the current (reduced) price period. */
  periodStart: string;
  merchantName: string;
  product: { slug: string; title: string; image_path: string | null };
};

/**
 * Current reductions by the Omnibus rule (RPC price_drops, migration 0042): price below our 30-day lowest, current
 * price period started in the last 30 days, best total price of the product, one row per product.
 */
export const getPriceDrops = cache(
  async (
    categoryPath: string | null,
    sort: DropSort,
    page: number,
    limit: number = DROPS_PAGE_SIZE,
  ): Promise<{ items: PriceDrop[]; total: number }> => {
    const rows =
      check(
        await anon().rpc("price_drops", {
          p_category_path: categoryPath ?? undefined,
          p_sort: sort,
          p_limit: limit,
          p_offset: (page - 1) * limit,
        }),
        "price_drops",
      ) ?? [];
    return {
      total: rows.length > 0 ? Number(rows[0].total_count) : 0,
      items: rows.map((r) => ({
        offerId: Number(r.offer_id),
        price: Number(r.price),
        lowest30d: Number(r.lowest_30d),
        historyDays: Number(r.history_days),
        periodStart: r.period_start,
        merchantName: r.merchant_name ?? "",
        product: { slug: r.product_slug, title: r.product_title, image_path: r.product_image_path },
      })),
    };
  },
);

/** Category path prefixes, e.g. "a/b/c" -> ["a", "a/b", "a/b/c"]. */
export function pathPrefixes(path: string): string[] {
  const parts = path.split("/");
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

export const MERCHANT_PAGE_SIZE = 24;

export type MerchantProduct = {
  offer_id: number;
  price: number;
  shipping_cost: number | null;
  availability: string;
  product: { slug: string; title: string; image_path: string | null; offer_count: number };
};

/**
 * The shop's active offers with their product (active products only), cheapest first, with the exact count.
 * The price is THIS shop's offer price, not the product's lowest price across shops.
 */
export const getMerchantProducts = cache(
  async (merchantId: number, page: number): Promise<{ items: MerchantProduct[]; total: number }> => {
    const from = (page - 1) * MERCHANT_PAGE_SIZE;
    const res = await anon()
      .from("offers")
      .select("id, price, shipping_cost, availability, product:products!inner(slug, title, image_path, offer_count, status)", {
        count: "exact",
      })
      .eq("merchant_id", merchantId)
      .eq("is_active", true)
      .eq("product.status", "active")
      .order("price")
      .order("id")
      .range(from, from + MERCHANT_PAGE_SIZE - 1);
    if (res.error?.code === "PGRST103") {
      // With count=exact PostgREST answers 416 for an offset past the end: report the total so the page can redirect.
      const head = await anon()
        .from("offers")
        .select("id, product:products!inner(status)", { count: "exact", head: true })
        .eq("merchant_id", merchantId)
        .eq("is_active", true)
        .eq("product.status", "active");
      if (head.error) throw new Error(`merchant products count: ${head.error.message}`);
      return { items: [], total: head.count ?? 0 };
    }
    if (res.error) throw new Error(`merchant products: ${res.error.message}`);
    const items = (res.data ?? []).map((r) => {
      const p = (Array.isArray(r.product) ? r.product[0] : r.product) as MerchantProduct["product"];
      return {
        offer_id: r.id,
        price: Number(r.price),
        shipping_cost: r.shipping_cost === null ? null : Number(r.shipping_cost),
        availability: r.availability,
        product: { slug: p.slug, title: p.title, image_path: p.image_path, offer_count: p.offer_count },
      };
    });
    return { items, total: res.count ?? 0 };
  },
);

export type SimilarProduct = Database["public"]["Functions"]["similar_products"]["Returns"][number];

/** Up to 6 products of the same category with a close title (similar_products RPC); never offers. */
export const getSimilarProducts = cache(async (productId: number): Promise<SimilarProduct[]> => {
  return check(await anon().rpc("similar_products", { p_product_id: productId, p_limit: 6 }), "similar_products") ?? [];
});

export type BrandSummary = { id: number; slug: string; name: string; productCount: number };

/** A brand with at least one listed product (brand_product_counts, migration 0057), or null. */
export const getBrandBySlug = cache(async (slug: string): Promise<BrandSummary | null> => {
  const rows = check(await anon().rpc("brand_product_counts", { p_slug: slug }), "brand_product_counts") ?? [];
  const r = rows[0];
  return r ? { id: Number(r.id), slug: r.slug, name: r.name, productCount: Number(r.product_count) } : null;
});

/** Every brand with listed products (sitemap). */
export const getBrands = cache(async (): Promise<BrandSummary[]> => {
  const rows = check(await anon().rpc("brand_product_counts", {}), "brand_product_counts") ?? [];
  return rows.map((r) => ({ id: Number(r.id), slug: r.slug, name: r.name, productCount: Number(r.product_count) }));
});

/**
 * A brand's products: search_products with the brand fixed (no facets call: search_facets has no brand argument, so
 * its counts would describe the whole catalog). Same past-the-end handling as searchListing.
 */
export const getBrandListing = cache(async (params: ListingParams, brandId: number): Promise<{ items: ListingItem[]; total: number }> => {
  const args = (p: ListingParams) => ({ ...toSearchArgs(p, null), p_brand_ids: [brandId] });
  const rows = check(await anon().rpc("search_products", args(params) as never), "search_products") ?? [];
  let total = rows.length ? Number(rows[0].total_count) : 0;
  if (!rows.length && params.page > 1) {
    const r = check(await anon().rpc("search_products", args({ ...params, page: 1 }) as never), "search_products") ?? [];
    total = r.length ? Number(r[0].total_count) : 0;
  }
  return { items: rows, total };
});

/** Lowest-price share facts of a shop (merchant_price_stats, migration 0058); null when nothing is compared. */
export const getMerchantPriceStats = cache(async (merchantId: number): Promise<{ compared: number; lowest: number } | null> => {
  const rows = check(await anon().rpc("merchant_price_stats", { p_merchant_id: merchantId }), "merchant_price_stats") ?? [];
  const r = rows[0];
  return r && Number(r.compared) > 0 ? { compared: Number(r.compared), lowest: Number(r.lowest) } : null;
});

/** Approved review counts per rating, 5 stars first (RLS: anon reads approved reviews only). */
export const getReviewDistribution = cache(async (merchantId: number): Promise<number[]> => {
  return Promise.all(
    [5, 4, 3, 2, 1].map(async (stars) => {
      const res = await anon()
        .from("reviews")
        .select("id", { count: "exact", head: true })
        .eq("merchant_id", merchantId)
        .eq("status", "approved")
        .eq("rating", stars);
      if (res.error) throw new Error(`reviews count: ${res.error.message}`);
      return res.count ?? 0;
    }),
  );
});

export type DropCategory = { path: string; name_ro: string; name_en: string; drops: number };

/**
 * Top-level categories with the most current price drops (price_drop_categories, migrations 0060-0061). The RPC runs
 * price_drops once per top-level category, and the home page is dynamic (session), so the result is cached across
 * requests for 60 s (public data, no request input; Cache Components are not enabled, hence unstable_cache).
 */
const dropCategoriesCached = unstable_cache(
  async (limit: number): Promise<DropCategory[]> => {
    const rows = check(await anon().rpc("price_drop_categories", { p_limit: limit }), "price_drop_categories") ?? [];
    return rows.map((r) => ({ path: r.path, name_ro: r.name_ro, name_en: r.name_en, drops: Number(r.drops) }));
  },
  ["price-drop-categories"],
  { revalidate: 60 },
);
export const getDropCategories = cache((limit = 6) => dropCategoriesCached(limit));
