import { describe, expect, it } from "vitest";
import {
  DB_BATCH,
  fileBatches,
  parseSitemapPart,
  PRODUCTS_PER_FILE,
  productFileCount,
  sitemapIndexXml,
  urlsetXml,
} from "@/lib/sitemap";

describe("sitemap parts", () => {
  it("parses only pages.xml and products-<n>.xml", () => {
    expect(parseSitemapPart("pages.xml")).toEqual({ kind: "pages" });
    expect(parseSitemapPart("products-0.xml")).toEqual({ kind: "products", page: 0 });
    expect(parseSitemapPart("products-12.xml")).toEqual({ kind: "products", page: 12 });
    for (const bad of ["products-01.xml", "products--1.xml", "products-1.XML", "products.xml", "pages", "../pages.xml", "products-1234567.xml"]) {
      expect(parseSitemapPart(bad)).toBeNull();
    }
  });

  it("counts product files and splits each into DB-sized batches", () => {
    expect(productFileCount(0)).toBe(0);
    expect(productFileCount(1)).toBe(1);
    expect(productFileCount(PRODUCTS_PER_FILE)).toBe(1);
    expect(productFileCount(PRODUCTS_PER_FILE + 1)).toBe(2);
    const b = fileBatches(1);
    expect(b[0]).toEqual([PRODUCTS_PER_FILE, PRODUCTS_PER_FILE + DB_BATCH - 1]);
    expect(b.at(-1)![1]).toBe(2 * PRODUCTS_PER_FILE - 1);
    expect(b).toHaveLength(PRODUCTS_PER_FILE / DB_BATCH);
    // Contiguous, no gaps or overlaps.
    for (let i = 1; i < b.length; i++) expect(b[i][0]).toBe(b[i - 1][1] + 1);
  });
});

describe("sitemap XML", () => {
  it("index lists pages.xml and one file per product chunk", () => {
    const xml = sitemapIndexXml("https://x.ro", PRODUCTS_PER_FILE * 2 + 5);
    expect(xml).toContain("<sitemapindex");
    expect(xml).toContain("<loc>https://x.ro/sitemap/pages.xml</loc>");
    expect(xml).toContain("<loc>https://x.ro/sitemap/products-2.xml</loc>");
    expect(xml).not.toContain("products-3.xml");
    expect(sitemapIndexXml("https://x.ro", 0)).not.toContain("products-");
  });

  it("urlset lists each path per locale with hreflang alternates, escaped", () => {
    const xml = urlsetXml("https://x.ro", ["ro", "en"], [
      { path: "/p/a&b", lastModified: "2026-12-01T10:00:00+02:00", priority: 0.6 },
      { path: "", lastModified: "not a date" },
    ]);
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml.match(/<url>/g)).toHaveLength(4);
    expect(xml).toContain("<loc>https://x.ro/ro/p/a&amp;b</loc>");
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="en" href="https://x.ro/en/p/a&amp;b"/>');
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="x-default" href="https://x.ro/ro/p/a&amp;b"/>');
    expect(xml).toContain("<lastmod>2026-12-01T08:00:00.000Z</lastmod>");
    expect(xml).toContain("<priority>0.6</priority>");
    expect(xml).not.toContain("a&b");
    expect(xml).not.toContain("Invalid");
    expect(urlsetXml("https://x.ro", ["ro"], [])).toMatch(/<urlset[^>]*>\n<\/urlset>/);
  });
});
