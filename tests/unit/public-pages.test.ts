import { describe, expect, it } from "vitest";
import { hasFilters, outOfRangePage, pageNumber, pageWindow, parseListingParams, stripControlChars, toQueryString, toSearchArgs, PAGE_SIZE } from "@/lib/listing/params";
import { DROPS_PAGE_SIZE, dropsQueryString, dropsTotalPages, parseDropsParams } from "@/lib/listing/drops-params";
import { parseDayRange } from "@/lib/product/shipping";
import { foldText, matchCategories, moveActive, parseSuggestQuery } from "@/lib/search/suggest";
import { omnibusDisplay } from "@/lib/product/omnibus";
import { changePoints, chartGeometry, dailyMinSeries, daysSince, seriesStats, sliceSeries } from "@/lib/product/price-chart";
import { isBotUserAgent, normalizeSource, parseOfferId, safeDestination } from "@/lib/go/redirect";
import { lowestIndexes, parseCompareSlugs, toggleCompare, unionSpecKeys, valuesDiffer } from "@/lib/compare/slugs";
import { productImageUrl, specText, storageOrigin } from "@/lib/storage";
import { installMode } from "@/lib/pwa/install";

describe("listing params", () => {
  it("pageNumber: 1-based, capped, junk is page 1", () => {
    expect(pageNumber(undefined)).toBe(1);
    expect(pageNumber("3")).toBe(3);
    expect(pageNumber(["4", "9"])).toBe(4);
    expect(pageNumber("0")).toBe(1);
    expect(pageNumber("-2")).toBe(1);
    expect(pageNumber("2.5")).toBe(1);
    expect(pageNumber("9999")).toBe(200);
  });
  it("in stock / free shipping: only the value 1 counts; round-trips; sent to the RPC only when on", () => {
    const on = parseListingParams({ in_stoc: "1", transport_gratuit: ["1", "0"] });
    expect(on).toMatchObject({ inStock: true, freeShipping: true });
    expect(hasFilters(on)).toBe(true);
    expect(toQueryString(on)).toBe("?in_stoc=1&transport_gratuit=1");
    expect(toSearchArgs(on, null)).toMatchObject({ p_in_stock: true, p_free_shipping: true });
    const off = parseListingParams({ in_stoc: "true", transport_gratuit: "" });
    expect(off).toMatchObject({ inStock: false, freeShipping: false });
    expect(hasFilters(off)).toBe(false);
    expect(toSearchArgs(off, null)).toMatchObject({ p_in_stock: undefined, p_free_shipping: undefined });
  });
  it("parses filters, specs and page", () => {
    const p = parseListingParams({
      q: "  iphone 15 ",
      sort: "price_asc",
      pret_min: "1000,5",
      pret_max: "3000",
      brand: ["3", "7,9", "x"],
      magazin: "2",
      "spec_Memorie RAM": ["8 GB", "16 GB", "8 GB"],
      spec_: "ignored",
      pagina: "3",
    });
    expect(p).toEqual({
      q: "iphone 15",
      sort: "price_asc",
      priceMin: 1000.5,
      priceMax: 3000,
      brandIds: [3, 7, 9],
      merchantIds: [2],
      inStock: false,
      freeShipping: false,
      specs: { "Memorie RAM": ["8 GB", "16 GB"] },
      page: 3,
    });
    expect(hasFilters(p)).toBe(true);
  });

  it("drops invalid values and swaps an inverted price range", () => {
    const p = parseListingParams({ sort: "evil", pret_min: "500", pret_max: "100", pagina: "-2", brand: "1;drop" }, "offers");
    expect(p.sort).toBe("offers");
    expect([p.priceMin, p.priceMax]).toEqual([100, 500]);
    expect(p.page).toBe(1);
    expect(p.brandIds).toEqual([]);
    expect(hasFilters(parseListingParams({ q: "x" }))).toBe(false);
  });

  it("round-trips to a query string without defaults", () => {
    const p = parseListingParams({ q: "tv", brand: ["2", "1"], spec_Diagonala: "55 inch", pagina: "2" });
    const qs = toQueryString(p);
    expect(qs).toBe("?q=tv&brand=2&brand=1&spec_Diagonala=55+inch&pagina=2");
    expect(parseListingParams(Object.fromEntries(new URLSearchParams(qs).entries()))).toMatchObject({ q: "tv", page: 2 });
    expect(toQueryString(parseListingParams({}))).toBe("");
  });

  it("maps to RPC args with offset", () => {
    const args = toSearchArgs(parseListingParams({ pagina: "2" }), "a/b");
    expect(args).toMatchObject({ p_category_path: "a/b", p_offset: PAGE_SIZE, p_limit: PAGE_SIZE, p_query: undefined, p_specs: undefined });
  });

  it("builds a page window with gaps", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageWindow(2, 3)).toEqual([1, 2, 3]);
  });
});

describe("Omnibus display", () => {
  it("shows no reduction without a prior 30-day reference above the current price", () => {
    expect(omnibusDisplay({ price: 100, oldPrice: 120, lowest30d: null, historyDays: 30 }).kind).toBe("none");
    expect(omnibusDisplay({ price: 100, oldPrice: 120, lowest30d: 100, historyDays: 30 }).kind).toBe("none");
    // The feed's old price alone never creates a discount (lowest of the last 30 days was lower).
    expect(omnibusDisplay({ price: 80, oldPrice: 100, lowest30d: 75, historyDays: 30 }).kind).toBe("none");
  });
  it("computes the reduction against the 30-day reference, not the feed old price", () => {
    expect(omnibusDisplay({ price: 80, oldPrice: 200, lowest30d: 100, historyDays: 30 })).toEqual({
      kind: "reduction",
      oldPrice: 100,
      percent: 20,
      lowest: 100,
      days: 30,
      partial: false,
    });
  });
  it("marks a partial history with the tracked days (at least 1)", () => {
    expect(omnibusDisplay({ price: 80, oldPrice: null, lowest30d: 100, historyDays: 12 })).toMatchObject({ days: 12, partial: true });
    expect(omnibusDisplay({ price: 80, oldPrice: null, lowest30d: 100, historyDays: 0 })).toMatchObject({ days: 1, partial: true });
  });
});

describe("price chart", () => {
  const now = new Date("2026-11-25T12:00:00Z");
  it("carries prices forward and takes the daily minimum across offers", () => {
    const s = dailyMinSeries(
      [
        { offer_id: 1, price: 100, recorded_at: "2026-11-20T08:00:00Z" },
        { offer_id: 2, price: 95, recorded_at: "2026-11-22T08:00:00Z" },
        { offer_id: 1, price: 90, recorded_at: "2026-11-24T08:00:00Z" },
      ],
      { now, days: 7, activeOfferIds: [1, 2] },
    );
    expect(s).toEqual([
      { date: "2026-11-20", min: 100 },
      { date: "2026-11-21", min: 100 },
      { date: "2026-11-22", min: 95 },
      { date: "2026-11-23", min: 95 },
      { date: "2026-11-24", min: 90 },
      { date: "2026-11-25", min: 90 },
    ]);
    expect(changePoints(s).map((p) => p.date)).toEqual(["2026-11-20", "2026-11-22", "2026-11-24", "2026-11-25"]);
  });
  it("stops expired offers after their last record and uses current prices today", () => {
    const s = dailyMinSeries([{ offer_id: 9, price: 50, recorded_at: "2026-11-23T08:00:00Z" }], {
      now,
      days: 4,
      activeOfferIds: [1],
      current: new Map([[1, 70]]),
    });
    expect(s).toEqual([
      { date: "2026-11-23", min: 50 },
      { date: "2026-11-25", min: 70 },
    ]);
  });
  it("builds an SVG step path", () => {
    expect(chartGeometry([], 100, 50)).toBeNull();
    const g = chartGeometry(
      [
        { date: "a", min: 10 },
        { date: "b", min: 20 },
      ],
      100,
      50,
      0,
    )!;
    expect(g.path).toBe("M0 50 H100 V0");
    expect([g.low, g.high]).toEqual([10, 20]);
    expect(chartGeometry([{ date: "a", min: 5 }], 100, 50, 8)!.path).toBe("M8 25 H92");
  });
});

describe("/go helpers", () => {
  it("validates offer ids", () => {
    expect(parseOfferId("123")).toBe(123);
    for (const bad of ["0", "-1", "1e3", "12a", "", "99999999999999999"]) expect(parseOfferId(bad)).toBeNull();
  });
  it("whitelists sources", () => {
    expect(normalizeSource(null)).toBe("product");
    expect(normalizeSource("compare")).toBe("compare");
    expect(normalizeSource("x")).toBe("other");
  });
  it("detects bots", () => {
    expect(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBotUserAgent("curl/8.4.0")).toBe(true);
    expect(isBotUserAgent("")).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36")).toBe(false);
  });
  it("only allows http(s) destinations", () => {
    expect(safeDestination("https://shop.ro/p?id=1&aff=x")).toBe("https://shop.ro/p?id=1&aff=x");
    expect(safeDestination("http://shop.ro/")).toBe("http://shop.ro/");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "//evil.com", "/local", "ftp://x.ro", "https://u:p@x.ro/", null]) {
      expect(safeDestination(bad)).toBeNull();
    }
  });
});

describe("compare + storage helpers", () => {
  it("parses compare slugs", () => {
    expect(parseCompareSlugs("a-1,B-2,a-1,bad slug,c,d,e")).toEqual(["a-1", "b-2", "c", "d"]);
    expect(parseCompareSlugs(undefined)).toEqual([]);
  });
  it("toggles with a max of 4", () => {
    expect(toggleCompare(["a"], "a")).toEqual({ list: [], full: false });
    expect(toggleCompare(["a", "b", "c", "d"], "e")).toEqual({ list: ["a", "b", "c", "d"], full: true });
    expect(unionSpecKeys([{ x: 1, y: 2 }, { y: 3, z: 4 }])).toEqual(["x", "y", "z"]);
  });
  it("builds storage URLs and spec text", () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://api.example.ro/";
    expect(productImageUrl("ab/c d.webp")).toBe("https://api.example.ro/storage/v1/object/public/product-images/ab/c%20d.webp");
    expect(productImageUrl("https://shop.ro/x.jpg")).toBeNull();
    expect(productImageUrl(null)).toBeNull();
    expect(storageOrigin()).toBe("https://api.example.ro");
    expect(storageOrigin("not a url")).toBeNull();
    expect(storageOrigin("")).toBeNull();
    expect(specText(["a", 2, true])).toBe("a, 2, true");
  });
});

describe("price chart periods", () => {
  const series = [
    { date: "2026-11-01", min: 100 },
    { date: "2026-11-20", min: 90 },
    { date: "2026-11-25", min: 95 },
    { date: "2026-11-30", min: 80 },
  ];
  it("slices the last N days ending at the last point", () => {
    expect(sliceSeries(series, 7).map((p) => p.date)).toEqual(["2026-11-25", "2026-11-30"]);
    expect(sliceSeries(series, 11).map((p) => p.date)).toEqual(["2026-11-20", "2026-11-25", "2026-11-30"]);
    expect(sliceSeries(series, null)).toHaveLength(4);
    expect(sliceSeries([], 7)).toEqual([]);
  });
  it("computes low, high and average", () => {
    expect(seriesStats(series)).toEqual({ low: 80, high: 100, avg: 91.25 });
    expect(seriesStats([])).toBeNull();
  });
  it("counts days since the first record, capped", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    expect(daysSince(undefined, now)).toBe(1);
    expect(daysSince("2026-12-04T08:00:00Z", now)).toBe(1);
    expect(daysSince("2026-11-04T08:00:00Z", now)).toBe(31);
    expect(daysSince("2010-01-01T00:00:00Z", now)).toBe(1830);
  });
});

describe("listing pagination past the last page", () => {
  it("redirects to the last real page only when the page is empty and out of range", () => {
    const p5 = parseListingParams({ pagina: "5" });
    expect(outOfRangePage(p5, PAGE_SIZE * 2 + 1, 0)).toBe(3);
    expect(outOfRangePage(p5, 0, 0)).toBe(1);
    expect(outOfRangePage(p5, PAGE_SIZE * 10, 3)).toBeNull();
    expect(outOfRangePage(parseListingParams({}), 0, 0)).toBeNull();
  });
});

describe("PWA install offer", () => {
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
  const chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142.0 Safari/537.36";
  it("picks prompt, iOS hint or nothing", () => {
    expect(installMode({ userAgent: chrome, standalone: false, canPrompt: true })).toBe("prompt");
    expect(installMode({ userAgent: chrome, standalone: false, canPrompt: false })).toBe("none");
    expect(installMode({ userAgent: iphone, standalone: false, canPrompt: false })).toBe("ios");
    expect(installMode({ userAgent: iphone, standalone: true, canPrompt: false })).toBe("none");
    expect(installMode({ userAgent: chrome, standalone: true, canPrompt: true })).toBe("none");
  });
});

describe("price drops params (/reduceri)", () => {
  it("defaults and round-trips", () => {
    expect(parseDropsParams({})).toEqual({ sort: "newest", category: null, page: 1 });
    const p = parseDropsParams({ sort: "percent", categorie: "IT-Electronice/Laptopuri", pagina: "3" });
    expect(p).toEqual({ sort: "percent", category: "it-electronice/laptopuri", page: 3 });
    expect(dropsQueryString(p)).toBe("?categorie=it-electronice%2Flaptopuri&sort=percent&pagina=3");
    expect(dropsQueryString(parseDropsParams({}))).toBe("");
  });
  it("drops invalid values instead of throwing", () => {
    expect(parseDropsParams({ sort: "price_desc'; drop table x", categorie: "../etc/passwd", pagina: "-2" })).toEqual({
      sort: "newest",
      category: null,
      page: 1,
    });
    expect(parseDropsParams({ categorie: "a/" }).category).toBeNull();
    expect(parseDropsParams({ categorie: "telefoane 😀" }).category).toBeNull();
    expect(parseDropsParams({ pagina: "99999" }).page).toBe(200);
    expect(parseDropsParams({ sort: ["price_asc", "percent"] }).sort).toBe("price_asc");
  });
  it("counts pages", () => {
    expect(dropsTotalPages(0)).toBe(1);
    expect(dropsTotalPages(DROPS_PAGE_SIZE)).toBe(1);
    expect(dropsTotalPages(DROPS_PAGE_SIZE + 1)).toBe(2);
  });
});

describe("search suggestions", () => {
  it("parses the query", () => {
    expect(parseSuggestQuery("  a ")).toBeNull();
    expect(parseSuggestQuery(null)).toBeNull();
    expect(parseSuggestQuery("  iphone   15 ")).toBe("iphone 15");
    expect(parseSuggestQuery("😀😀")).toBe("😀😀");
    expect(parseSuggestQuery("x".repeat(120))).toBe("x".repeat(120));
    expect(parseSuggestQuery("x".repeat(121))).toBeNull();
  });
  it("folds diacritics", () => {
    expect(foldText("Mașini de spălat ȘȚĂÎÂ")).toBe("masini de spalat staia");
  });
  it("matches categories by word prefixes, roots first", () => {
    const cats = [
      { path: "it/telefoane", depth: 1, n: "Telefoane mobile" },
      { path: "electrocasnice/masini-spalat", depth: 1, n: "Mașini de spălat" },
      { path: "telefonie", depth: 0, n: "Telefonie" },
    ];
    expect(matchCategories(cats, "tel", (c) => c.n).map((c) => c.path)).toEqual(["telefonie", "it/telefoane"]);
    expect(matchCategories(cats, "tel mob", (c) => c.n).map((c) => c.path)).toEqual(["it/telefoane"]);
    expect(matchCategories(cats, "masini spal", (c) => c.n)[0]).toEqual({ path: "electrocasnice/masini-spalat", name: "Mașini de spălat" });
    expect(matchCategories(cats, "' or 1=1 --", (c) => c.n)).toEqual([]);
    expect(matchCategories(cats, "--", (c) => c.n)).toEqual([]);
  });
  it("moves the highlighted option and wraps through the input", () => {
    expect(moveActive(-1, 1, 3)).toBe(0);
    expect(moveActive(2, 1, 3)).toBe(-1);
    expect(moveActive(-1, -1, 3)).toBe(2);
    expect(moveActive(0, -1, 3)).toBe(-1);
    expect(moveActive(-1, 1, 0)).toBe(-1);
  });
});

describe("compare differences", () => {
  it("detects differing spec values", () => {
    expect(valuesDiffer(["8 GB", "8 gb", " 8  GB "])).toBe(false);
    expect(valuesDiffer(["8 GB", "16 GB"])).toBe(true);
    expect(valuesDiffer(["8 GB", ""])).toBe(true);
    expect(valuesDiffer(["", ""])).toBe(false);
  });
  it("marks the lowest value only when there is something to compare", () => {
    expect(lowestIndexes([300, 200, null, 200])).toEqual([1, 3]);
    expect(lowestIndexes([300, null])).toEqual([]);
    expect(lowestIndexes([200, 200])).toEqual([]);
    expect(lowestIndexes([null, null])).toEqual([]);
  });
});

describe("delivery time", () => {
  it("parses working-day ranges and rejects free text", () => {
    expect(parseDayRange("1-2")).toEqual({ days: "1-2", max: 2 });
    expect(parseDayRange(" 2 – 4 ")).toEqual({ days: "2-4", max: 4 });
    expect(parseDayRange("1")).toEqual({ days: "1", max: 1 });
    expect(parseDayRange("3-3")).toEqual({ days: "3", max: 3 });
    expect(parseDayRange("4-2")).toBeNull();
    expect(parseDayRange("24h")).toBeNull();
    expect(parseDayRange("")).toBeNull();
    expect(parseDayRange(null)).toBeNull();
    expect(parseDayRange("123")).toBeNull();
  });
});

describe("control characters in URL parameters", () => {
  it("become spaces in the query and spec filters (Postgres text cannot hold NUL)", () => {
    const p = parseListingParams({ q: "a\u0000b\tc\u007f", spec_culoare: ["ro\u0000su", "\u0001"], ["spec_a\u0000"]: "x" });
    expect(p.q).toBe("a b c");
    expect(p.specs.culoare).toEqual(["ro su"]);
    expect(p.specs["a"]).toEqual(["x"]);
    expect(JSON.stringify(p)).not.toMatch(/[\u0000-\u001f\u007f]/);
  });
  it("suggestions ignore them too", () => {
    expect(parseSuggestQuery("te\u0000lefon")).toBe("te lefon");
    expect(parseSuggestQuery("\u0000\u0000")).toBeNull();
  });
});

describe("stripControlChars", () => {
  it("replaces every C0 control and DEL, keeps other text", () => {
    expect(stripControlChars("a\u0000b\u001fc\u007fd\u0080ș")).toBe("a b c d\u0080ș");
    expect(stripControlChars("")).toBe("");
  });
});
