import { connection } from "next/server";
import { routing } from "@/i18n/routing";
import { NOINDEX, SITE_URL } from "@/lib/app-version";
import { catalogClient, getBrands, getCategoryTree } from "@/lib/catalog/queries";
import { fileBatches, parseSitemapPart, SITEMAP_HEADERS, urlsetXml, type SitemapEntry } from "@/lib/sitemap";

const STATIC_PATHS = [
  "",
  "/reduceri",
  "/cum-ordonam",
  "/despre-noi",
  "/despre-afiliere",
  "/confidentialitate",
  "/termeni",
  "/cookie-uri",
  "/informatii-legale",
  "/contact",
];

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

async function pageEntries(): Promise<SitemapEntry[]> {
  const [tree, brands, merchants] = await Promise.all([
    getCategoryTree(),
    getBrands(),
    // RLS shows anon only active shops.
    catalogClient().from("merchants").select("slug").order("id"),
  ]);
  if (merchants.error) throw new Error(merchants.error.message);
  return [
    ...STATIC_PATHS.map((p) => ({ path: p, priority: p === "" ? 1 : 0.3 })),
    ...tree.filter((c) => Number(c.product_count) > 0).map((c) => ({ path: `/c/${c.path}`, priority: 0.7 })),
    ...(merchants.data ?? []).map((m) => ({ path: `/magazin/${m.slug}`, priority: 0.4 })),
    ...brands.map((b) => ({ path: `/brand/${b.slug}`, priority: 0.5 })),
  ];
}

async function productEntries(page: number): Promise<SitemapEntry[]> {
  const out: SitemapEntry[] = [];
  // PostgREST returns at most PGRST_DB_MAX_ROWS (1000) rows per request: read the file's slice in batches.
  for (const [from, to] of fileBatches(page)) {
    const { data, error } = await catalogClient()
      .from("products")
      .select("slug, updated_at")
      .gt("offer_count", 0)
      .order("id")
      .range(from, to);
    if (error) throw new Error(error.message);
    for (const p of data ?? []) out.push({ path: `/p/${p.slug}`, lastModified: p.updated_at, priority: 0.6 });
    if ((data ?? []).length < to - from + 1) break;
  }
  return out;
}

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  await connection();
  const part = parseSitemapPart((await ctx.params).file);
  if (!part || NOINDEX) return notFound();
  const entries = part.kind === "pages" ? await pageEntries() : await productEntries(part.page);
  // An empty product file past the end is a 404 (the index never lists it); pages.xml always exists.
  if (part.kind === "products" && entries.length === 0) return notFound();
  return new Response(urlsetXml(SITE_URL, routing.locales, entries, routing.defaultLocale), { headers: SITEMAP_HEADERS });
}
