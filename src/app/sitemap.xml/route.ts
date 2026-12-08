import { connection } from "next/server";
import { NOINDEX, SITE_URL } from "@/lib/app-version";
import { catalogClient } from "@/lib/catalog/queries";
import { emptySitemapIndexXml, SITEMAP_HEADERS, sitemapIndexXml } from "@/lib/sitemap";

// Sitemap index: /sitemap/pages.xml plus one /sitemap/products-<n>.xml per PRODUCTS_PER_FILE products with offers.
export async function GET() {
  await connection(); // dynamic: never built at image build time (no DB there)
  if (NOINDEX) return new Response(emptySitemapIndexXml(), { headers: SITEMAP_HEADERS });
  const { count, error } = await catalogClient()
    .from("products")
    .select("id", { count: "exact", head: true })
    .gt("offer_count", 0);
  if (error) throw new Error(error.message);
  return new Response(sitemapIndexXml(SITE_URL, count ?? 0), { headers: SITEMAP_HEADERS });
}
