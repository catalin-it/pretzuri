// Sitemap XML builders (pure, unit-tested). /sitemap.xml is an index; the URLs live in /sitemap/pages.xml
// (static pages, categories, shops) and /sitemap/products-<n>.xml (products with offers, PRODUCTS_PER_FILE each).
// Every URL is listed once per locale with hreflang alternates, so a file holds at most 2 x PRODUCTS_PER_FILE URLs,
// well under the 50,000-URL / 50 MB protocol limit.

export const PRODUCTS_PER_FILE = 20_000;
export const SITEMAP_HEADERS = {
  "Content-Type": "application/xml; charset=utf-8",
  "Cache-Control": "public, max-age=3600",
};

export type SitemapEntry = { path: string; lastModified?: string | null; priority?: number };
export type SitemapPart = { kind: "pages" } | { kind: "products"; page: number };

export function xmlEscape(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function lastmod(value: string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** "pages.xml" or "products-<n>.xml" (n without leading zeros); anything else is not a sitemap part. */
export function parseSitemapPart(file: string): SitemapPart | null {
  if (file === "pages.xml") return { kind: "pages" };
  const m = /^products-(0|[1-9]\d{0,5})\.xml$/.exec(file);
  return m ? { kind: "products", page: Number(m[1]) } : null;
}

/** PostgREST row cap per request (PGRST_DB_MAX_ROWS). */
export const DB_BATCH = 1000;

/** Inclusive [from, to] row ranges (by id order) that make up product file `page`. */
export function fileBatches(page: number): [number, number][] {
  const start = page * PRODUCTS_PER_FILE;
  const out: [number, number][] = [];
  for (let from = start; from < start + PRODUCTS_PER_FILE; from += DB_BATCH) {
    out.push([from, Math.min(from + DB_BATCH, start + PRODUCTS_PER_FILE) - 1]);
  }
  return out;
}

export function productFileCount(productCount: number): number {
  return Math.ceil(Math.max(0, productCount) / PRODUCTS_PER_FILE);
}

export function sitemapIndexXml(siteUrl: string, productCount: number): string {
  const files = ["pages.xml", ...Array.from({ length: productFileCount(productCount) }, (_, i) => `products-${i}.xml`)];
  const body = files.map((f) => `<sitemap><loc>${xmlEscape(`${siteUrl}/sitemap/${f}`)}</loc></sitemap>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}

export function emptySitemapIndexXml(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</sitemapindex>\n`;
}

/** Same alternates as the pages' <head> (src/lib/seo.ts): one per locale plus x-default = the default locale. */
export function urlsetXml(
  siteUrl: string,
  locales: readonly string[],
  entries: SitemapEntry[],
  defaultLocale = locales[0],
): string {
  const rows: string[] = [];
  const link = (lang: string, href: string) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${xmlEscape(href)}"/>`;
  for (const e of entries) {
    const alternates =
      locales.map((l) => link(l, `${siteUrl}/${l}${e.path}`)).join("") +
      link("x-default", `${siteUrl}/${defaultLocale}${e.path}`);
    const mod = lastmod(e.lastModified);
    for (const l of locales) {
      rows.push(
        `<url><loc>${xmlEscape(`${siteUrl}/${l}${e.path}`)}</loc>${alternates}` +
          (mod ? `<lastmod>${mod}</lastmod>` : "") +
          (e.priority !== undefined ? `<priority>${e.priority}</priority>` : "") +
          `</url>`,
      );
    }
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n` +
    (rows.length ? rows.join("\n") + "\n" : "") +
    `</urlset>\n`
  );
}
