import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { normalizeOffer } from "../normalize/offer.js";
import {
  apiAdvertiserId,
  emptyApiStats,
  externalIdFromUrl,
  isTrackingLink,
  readProfitshareApi,
  toHttps,
} from "./api-source.js";
import { apiErrorCode, ProfitshareClient, queryString, signature, type ProductsPage } from "./client.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(fs.readFileSync(path.resolve(here, "../../fixtures/profitshare-api-products.json"), "utf8")) as {
  pages: { result: { current_page: number; total_pages: number; products: Record<string, unknown>[] } }[];
};

const DATE = new Date("2012-07-17T14:52:54Z");
const creds = { user: "test-user", key: "secret-key-123" };

function mockFetch(responses: { status: number; body: string }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift() ?? { status: 500, body: "" };
    return new Response(r.body, { status: r.status });
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const client = (fetchImpl: typeof fetch, sleeps: number[] = []) =>
  new ProfitshareClient(creds, { fetchImpl, now: () => DATE, minIntervalMs: 0, sleep: async (ms) => void sleeps.push(ms) });

describe("Profitshare client", () => {
  beforeEach(() => ProfitshareClient.resetThrottle());

  it("shares one throttle across clients and reserves the slot before waiting", async () => {
    const sleeps: number[] = [];
    const ok = () => mockFetch([{ status: 200, body: JSON.stringify({ result: [] }) }]).impl;
    const mk = (f: typeof fetch) => new ProfitshareClient(creds, { fetchImpl: f, now: () => DATE, minIntervalMs: 1000, sleep: async (ms) => void sleeps.push(ms) });
    await Promise.all([mk(ok()).advertisers(), mk(ok()).advertisers(), mk(ok()).advertisers()]);
    // First call goes at once; the next two wait about 1 s and 2 s (not both 1 s).
    expect(sleeps).toHaveLength(2);
    expect(sleeps[0]).toBeGreaterThan(900);
    expect(sleeps[1]).toBeGreaterThan(1900);
    ProfitshareClient.resetThrottle();
  });

  it("signs METHOD + route + '/?' + query + '/' + user + date with HMAC-SHA1 (documented PHP sample)", async () => {
    const { impl, calls } = mockFetch([{ status: 200, body: JSON.stringify(fixture.pages[0]) }]);
    await client(impl).productsPage("57323", 1);
    const h = calls[0]!.init.headers as Record<string, string>;
    const date = "Tue, 17 Jul 2012 14:52:54 GMT";
    const expected = crypto
      .createHmac("sha1", creds.key)
      .update(`GETaffiliate-products/?page=1&filters[advertiser]=57323/${creds.user}${date}`)
      .digest("hex");
    expect(calls[0]!.url).toBe("https://api.profitshare.ro/affiliate-products/?page=1&filters[advertiser]=57323");
    expect(h.Date).toBe(date);
    expect(h["X-PS-Client"]).toBe(creds.user);
    expect(h["X-PS-Accept"]).toBe("json");
    expect(h["X-PS-Auth"]).toBe(expected);
    expect(signature("get", "/affiliate-products", "page=1&filters[advertiser]=57323", creds.user, date, creds.key)).toBe(expected);
  });

  it("signs requests without a query as METHOD + route + '/' + user + date (live API, 2026-12-11)", async () => {
    const { impl, calls } = mockFetch([{ status: 200, body: JSON.stringify({ result: [] }) }]);
    await client(impl).advertisers();
    const date = "Tue, 17 Jul 2012 14:52:54 GMT";
    const expected = crypto.createHmac("sha1", creds.key).update(`GETaffiliate-advertisers/${creds.user}${date}`).digest("hex");
    expect((calls[0]!.init.headers as Record<string, string>)["X-PS-Auth"]).toBe(expected);
  });

  it("keeps brackets and commas in the query string", () => {
    expect(queryString({ page: 2, "filters[advertiser]": "45,41", x: undefined })).toBe("page=2&filters[advertiser]=45,41");
  });

  it("waits a minute after 429 and retries; errors carry the code, never the credentials", async () => {
    const sleeps: number[] = [];
    const { impl } = mockFetch([
      { status: 429, body: "" },
      { status: 400, body: "<error><code>InvalidSignature</code><message>bad</message></error>" },
    ]);
    const err = await client(impl, sleeps).advertisers().catch((e: Error) => e);
    expect(sleeps).toContain(61_000);
    expect(String(err)).toContain("HTTP 400 InvalidSignature");
    expect(String(err)).not.toContain(creds.user);
    expect(String(err)).not.toContain(creds.key);
  });

  it("gives up after the retries on network errors with a generic message", async () => {
    const impl = (async () => {
      throw new Error(`connect ECONNREFUSED with ${creds.key}`);
    }) as unknown as typeof fetch;
    const err = await client(impl).advertisers().catch((e: Error) => e);
    expect(String(err)).toBe("ProfitshareApiError: Profitshare GET affiliate-advertisers: network error");
  });

  it("parses advertisers with their affiliate status", async () => {
    // Live shape (2026-12-11): no affiliate_statuses; catalog date and commissions instead.
    const body = {
      result: [
        { id: "100", name: "Shop 1", url: "https://www.shop1.example.ro", category: "Fashion", advertiser_identifier: "abc",
          affiliate_identifier: "xyz", last_update_products: "2026-12-10 06:00:56", commissions: [{ type: "CPS", value: "8.00%" }] },
        { id: "101", name: "Service", category: "Servicii", commissions: [] },
      ],
    };
    const { impl } = mockFetch([{ status: 200, body: JSON.stringify(body) }]);
    expect(await client(impl).advertisers()).toEqual([
      { id: "100", name: "Shop 1", url: "https://www.shop1.example.ro", category: "Fashion", logo: null, lastUpdateProducts: "2026-12-10 06:00:56", commission: "CPS 8.00%" },
      { id: "101", name: "Service", url: null, category: "Servicii", logo: null, lastUpdateProducts: null, commission: null },
    ]);
  });

  it("posts affiliate-links as an indexed form and maps url -> ps_url", async () => {
    const { impl, calls } = mockFetch([
      {
        status: 200,
        body: JSON.stringify({
          result: [
            { name: "pz0", url: "https://s.ro/a%20b", ps_url: "https://profitshare.ro/l/1" },
            { name: "other", url: "https://s.ro/c", ps_url: "https://profitshare.ro/l/2" },
          ],
        }),
      },
    ]);
    const m = await client(impl).createLinks(["https://s.ro/a b", "https://s.ro/c"]);
    // Matched by the name we sent even though the echoed url was re-encoded; else by the echoed url.
    expect(m.get("https://s.ro/a b")).toBe("https://profitshare.ro/l/1");
    expect(m.get("https://s.ro/c")).toBe("https://profitshare.ro/l/2");
    expect(decodeURIComponent(String(calls[0]!.init.body)).replace(/\+/g, " ")).toBe(
      "0[name]=pz0&0[url]=https://s.ro/a b&1[name]=pz1&1[url]=https://s.ro/c",
    );
  });

  it("reads safe error codes only", () => {
    expect(apiErrorCode('{"code":"TOO_MANY_REQUESTS"}')).toBe("TOO_MANY_REQUESTS");
    expect(apiErrorCode("<code>a b; drop</code>")).toBeNull();
  });
});

describe("Profitshare API source", () => {
  it("recognizes API source urls", () => {
    expect(apiAdvertiserId("https://api.profitshare.ro/affiliate-products/?filters[advertiser]=57323")).toBe("57323");
    expect(apiAdvertiserId("https://api.profitshare.ro/affiliate-products?filters%5Badvertiser%5D=12")).toBe("12");
    expect(apiAdvertiserId("https://api.profitshare.ro/affiliate-products/?filters[advertiser]=1,2")).toBeNull();
    expect(apiAdvertiserId("https://evil.example/affiliate-products/?filters[advertiser]=1")).toBeNull();
    expect(apiAdvertiserId("https://feeds.profitshare.ro/x.xml")).toBeNull();
  });

  it("tells tracking links apart and derives stable ids", () => {
    expect(isTrackingLink("https://l.profitshare.ro/l/abc")).toBe(true);
    expect(isTrackingLink("https://profitshare.ro.evil.ro/l/abc")).toBe(false);
    expect(isTrackingLink("javascript://app.profitshare.ro/%0aalert(1)")).toBe(false);
    expect(toHttps("http://app.profitshare.ro/lps/a/")).toBe("https://app.profitshare.ro/lps/a/");
    expect(toHttps("//app.profitshare.ro/lps/a/")).toBe("https://app.profitshare.ro/lps/a/");
    expect(externalIdFromUrl("https://Shop.ro/p1/#x")).toBe(externalIdFromUrl("http://shop.ro/p1"));
    expect(externalIdFromUrl("https://shop.ro/p?b=2&utm_source=ps&a=1")).toBe(externalIdFromUrl("https://shop.ro/p?a=1&b=2"));
    expect(externalIdFromUrl("https://shop.ro/p?id=1")).not.toBe(externalIdFromUrl("https://shop.ro/p?id=2"));
  });

  function fakeClient(linkResult: Map<string, string> | Error) {
    const created: string[][] = [];
    return {
      created,
      productsPage: async (_id: string, page: number): Promise<ProductsPage> => {
        const r = fixture.pages[page - 1]!.result;
        return { currentPage: r.current_page, totalPages: r.total_pages, recordsPerPage: 20, products: r.products };
      },
      createLinks: async (urls: string[]) => {
        created.push(urls);
        if (linkResult instanceof Error) throw linkResult;
        return new Map([...linkResult].filter(([u]) => urls.includes(u)));
      },
    };
  }

  async function collect(c: ReturnType<typeof fakeClient>, known = new Map<string, string>()) {
    const stats = emptyApiStats();
    const out = [];
    for await (const ev of readProfitshareApi(c, "41", {}, { knownLinks: known, stats })) out.push(ev);
    return { out, stats };
  }

  it("maps every page, creates missing tracking links once, reuses known ones", async () => {
    const p1 = "https://magazin-test.example.ro/laptop-lenovo-ideapad-slim-3-p1.html";
    const p2 = "https://magazin-test.example.ro/samsung-galaxy-a55-p2.html";
    const c = fakeClient(new Map([[p2, "https://profitshare.ro/l/p2"]]));
    const { out, stats } = await collect(c, new Map([[p1, "https://profitshare.ro/l/p1"]]));
    expect(out).toHaveLength(4);
    expect(c.created).toEqual([[p2]]);
    expect(stats).toMatchObject({ pages: 2, linksReused: 1, linksCreated: 1, linksMissing: 0, linkError: null });
    const first = "offer" in out[0]! ? out[0].offer : null;
    expect(first).toMatchObject({
      id: externalIdFromUrl(p1),
      title: "Laptop Lenovo IdeaPad Slim 3 15IRH8 16GB 512GB SSD",
      brand: "Lenovo",
      category: ["Laptopuri"],
      price: "2999",
      url: p1,
      affiliateUrl: "https://profitshare.ro/l/p1",
      imageUrl: "https://magazin-test.example.ro/img/p1.jpg",
    });
    const third = "offer" in out[2]! ? out[2].offer : null;
    // A link that is already a tracking link is kept as both URLs; empty image_original falls back to image.
    expect(third).toMatchObject({ url: "https://l.profitshare.ro/l/abc123", affiliateUrl: "https://l.profitshare.ro/l/abc123" });
    expect(third?.imageUrl).toBe("https://static.profitshare.ro/thumbs/test/p3.jpg");
  });

  it("normalizes API rows: RON price with VAT, affiliate URL kept, row without link rejected", async () => {
    const c = fakeClient(new Map());
    const { out } = await collect(c, new Map([["https://magazin-test.example.ro/laptop-lenovo-ideapad-slim-3-p1.html", "https://profitshare.ro/l/p1"]]));
    const rows = out.map((ev) => ("offer" in ev ? normalizeOffer(ev.offer, { affiliate: true, allowedCurrencies: ["RON"] }) : null));
    expect(rows[0]).toMatchObject({ ok: true, offer: { price: 2999, currency: "RON", affiliateUrl: "https://profitshare.ro/l/p1", availability: "unknown" } });
    expect(rows[3]).toMatchObject({ ok: false });
  });

  it("imports without tracking links when link creation fails, and stops asking", async () => {
    const c = fakeClient(new Error("Profitshare POST affiliate-links: HTTP 400"));
    const { out, stats } = await collect(c);
    expect(c.created).toHaveLength(1);
    expect(stats.linkError).toContain("HTTP 400");
    expect(stats.linksMissing).toBe(2);
    const first = "offer" in out[0]! ? out[0].offer : null;
    expect(first?.affiliateUrl).toBeUndefined();
  });

  it("fails the run on inconsistent paging instead of importing a truncated catalog", async () => {
    const page = (p: Partial<ProductsPage>): ProductsPage => ({ currentPage: 1, totalPages: 1, recordsPerPage: 20, products: [], ...p });
    const run = async (pages: ProductsPage[]) => {
      const c = { productsPage: async (_: string, n: number) => pages[n - 1]!, createLinks: async () => new Map<string, string>() };
      const out = [];
      for await (const ev of readProfitshareApi(c, "41", {}, { createLinks: false })) out.push(ev);
      return out;
    };
    const full = Array.from({ length: 20 }, (_, i) => ({ name: `p${i}`, link: `https://s.ro/${i}`, price_vat: 1 }));
    await expect(run([page({ totalPages: NaN, products: full })])).rejects.toThrow("no total_pages");
    await expect(run([page({ totalPages: 3, products: full }), page({ totalPages: 3 })])).rejects.toThrow("page 2 of 3 is empty");
    await expect(run([page({ totalPages: 0, products: full })])).rejects.toThrow("total_pages is 0");
    // A small catalog without total_pages, and an empty catalog, are fine.
    expect(await run([page({ totalPages: NaN, products: full.slice(0, 3) })])).toHaveLength(3);
    expect(await run([page({ totalPages: 0 })])).toHaveLength(0);
  });

  it("live shape: keeps the API's affiliate_link (scheme added), free_shipping = 1 means 0 lei, no link creation", async () => {
    const shop = "https://shop.example.ro/produs-1/";
    const live = {
      last_update: "2026-12-10 06:00:56",
      link: shop,
      affiliate_link: "//app.profitshare.ro/lps/abc/XyZ/?redirect=https%3A%2F%2Fshop.example.ro%2Fprodus-1%2F",
      name: "Produs 1",
      description: "",
      image: "http://static.profitshare.ro/x/1.jpg",
      image_original: "http://static.profitshare.ro/x/1o.jpg",
      price_vat: 82.5,
      price: 68.18,
      price_discounted: "",
      advertiser_id: 1,
      advertiser_name: "shop.example.ro",
      category_name: "Produse Naturiste",
      brand_name: "BRAND",
      part_number: "SWP2",
      free_shipping: 1,
    };
    const created: string[][] = [];
    const c = {
      productsPage: async () => ({ currentPage: 1, totalPages: 1, recordsPerPage: 20, products: [live, { ...live, link: `${shop}x`, free_shipping: 0 }] }),
      createLinks: async (u: string[]) => (created.push(u), new Map<string, string>()),
    };
    const stats = emptyApiStats();
    const out = [];
    for await (const ev of readProfitshareApi(c, "1", {}, { stats })) out.push(ev);
    expect(created).toHaveLength(0);
    expect(stats).toMatchObject({ linksGiven: 2, linksMissing: 0 });
    const o = "offer" in out[0]! ? out[0].offer : null;
    expect(o).toMatchObject({
      id: externalIdFromUrl(shop),
      url: shop,
      affiliateUrl: "https://app.profitshare.ro/lps/abc/XyZ/?redirect=https%3A%2F%2Fshop.example.ro%2Fprodus-1%2F",
      price: "82.5",
      shippingCost: "0",
      brand: "BRAND",
    });
    // part_number is the shop's code, not an MPN (opt in with field_map).
    expect(o?.mpn).toBeUndefined();
    const o2 = "offer" in out[1]! ? out[1].offer : null;
    expect(o2?.shippingCost).toBeUndefined();
  });

  it("keeps one offer per shop link and counts the skipped duplicates", async () => {
    const row = (part: string, link = "https://s.example.ro/p1") => ({ name: "P", link, affiliate_link: "//app.profitshare.ro/lps/a/b/", price_vat: 1, part_number: part });
    const c = {
      productsPage: async () => ({ currentPage: 1, totalPages: 1, recordsPerPage: 20, products: [row("1"), row("2"), row("3", "https://s.example.ro/p2")] }),
      createLinks: async () => new Map<string, string>(),
    };
    const stats = emptyApiStats();
    const out = [];
    for await (const ev of readProfitshareApi(c, "1", { field_map: { mpn: "part_number" } }, { stats })) out.push(ev);
    expect(out).toHaveLength(2);
    expect(stats.duplicateLinks).toBe(1);
    expect("offer" in out[0]! ? out[0].offer.mpn : null).toBe("1");
  });
});
