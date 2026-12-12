import { describe, expect, it } from "vitest";
import { normalizeOffer } from "../normalize/offer.js";
import { emptyTpStats, readTwoPerformantApi, tpApiSource } from "./api-source.js";
import { comparatorUsage, newTpSessionStore, quicklink, SIGN_IN_COOLDOWN_MS, tpCredentialsFromEnv, TwoPerformantClient } from "./client.js";

const creds = { email: "a@b.example", password: "pw-secret", userKey: "uk-secret" };

function mockFetch(responses: { status: number; body: unknown; headers?: Record<string, string> }[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const r = responses.shift() ?? { status: 500, body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status, headers: r.headers });
  }) as unknown as typeof fetch;
  return { impl, calls };
}
const session = (tok: string) => ({ "access-token": tok, client: "c1", uid: "a@b.example" });

describe("2Performant client", () => {
  it("signs in with the user-key header, then sends the session and keeps the rotated token", async () => {
    const { impl, calls } = mockFetch([
      { status: 200, body: { user: { role: "affiliate", unique_code: "aff1" } }, headers: session("t1") },
      { status: 200, body: { programs: [], metadata: { pagination: { pages: 1 } } }, headers: session("t2") },
      { status: 200, body: { programs: [] } },
    ]);
    const c = new TwoPerformantClient(creds, { fetchImpl: impl, minIntervalMs: 0, sleep: async () => undefined });
    await c.programs(1, "accepted");
    await c.programs(2);
    expect(calls[0]!.url).toBe("https://api.2performant.com/users/sign_in.json");
    expect((calls[0]!.init.headers as Record<string, string>)["user-key"]).toBe("uk-secret");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ user: { email: creds.email, password: creds.password } });
    expect(calls[1]!.url).toContain("affiliate/programs.json?page=1&perpage=50&filter%5Brelation%5D=accepted");
    expect((calls[1]!.init.headers as Record<string, string>)["access-token"]).toBe("t1");
    expect((calls[2]!.init.headers as Record<string, string>)["access-token"]).toBe("t2");
    expect(c.affCode).toBe("aff1");
  });

  it("errors carry route and status only, never credentials", async () => {
    const { impl } = mockFetch([{ status: 401, body: { errors: ["Invalid login credentials"] } }]);
    const err = await new TwoPerformantClient(creds, { fetchImpl: impl, minIntervalMs: 0, maxRetries: 0, sleep: async () => undefined })
      .signIn()
      .catch((e: Error) => e);
    expect(String(err)).toBe("TwoPerformantApiError: 2Performant POST users/sign_in: HTTP 401");
  });

  it("shares one sign-in between clients of the same store", async () => {
    const { impl, calls } = mockFetch([
      { status: 200, body: { user: { role: "affiliate", unique_code: "aff1" } }, headers: session("t1") },
      { status: 200, body: { programs: [] }, headers: session("t2") },
      { status: 200, body: { programs: [] } },
    ]);
    const store = newTpSessionStore();
    const opts = { fetchImpl: impl, minIntervalMs: 0, sleep: async () => undefined, sessionStore: store };
    const a = new TwoPerformantClient(creds, opts);
    await a.signIn();
    await a.programs(1);
    const b = new TwoPerformantClient(creds, opts);
    await b.signIn();
    await b.programs(1);
    expect(calls.filter((c) => c.url.includes("sign_in"))).toHaveLength(1);
    expect(b.affCode).toBe("aff1");
    expect((calls[2]!.init.headers as Record<string, string>)["access-token"]).toBe("t2");
  });

  it("does not retry a refused sign-in before the cooldown ends", async () => {
    const { impl, calls } = mockFetch([
      { status: 401, body: {} },
      { status: 200, body: { user: { role: "affiliate", unique_code: "aff1" } }, headers: session("t1") },
    ]);
    let t = 1_000_000;
    const store = newTpSessionStore();
    const mk = () => new TwoPerformantClient(creds, { fetchImpl: impl, minIntervalMs: 0, maxRetries: 0, sleep: async () => undefined, sessionStore: store, now: () => t });
    await expect(mk().signIn()).rejects.toThrow(/HTTP 401/);
    await expect(mk().signIn()).rejects.toThrow(/refused earlier/);
    expect(calls).toHaveLength(1);
    t += SIGN_IN_COOLDOWN_MS;
    await mk().signIn();
    expect(calls).toHaveLength(2);
  });

  it("refuses a non-affiliate account", async () => {
    const { impl } = mockFetch([{ status: 200, body: { user: { role: "advertiser" } }, headers: session("t") }]);
    const err = await new TwoPerformantClient(creds, { fetchImpl: impl, minIntervalMs: 0 }).signIn().catch((e: Error) => e);
    expect(String(err)).toContain("not affiliate");
  });

  it("reads the comparator preference and builds quicklinks", () => {
    expect(comparatorUsage([{ name: "Email", usage: "no" }, { name: "Price Comparison Services", usage: "yes" }])).toBe("yes");
    expect(comparatorUsage(null)).toBeNull();
    expect(quicklink("aff1", "prog1", "https://shop.example.ro/p?a=1&b=2")).toBe(
      "https://event.2performant.com/events/click?ad_type=quicklink&aff_code=aff1&unique=prog1&redirect_to=https%3A%2F%2Fshop.example.ro%2Fp%3Fa%3D1%26b%3D2",
    );
  });

  it("decodes the base64 credentials from the env (any character survives)", () => {
    const b = (s: string) => Buffer.from(s).toString("base64");
    expect(tpCredentialsFromEnv({ TWOPERFORMANT_EMAIL_B64: b("x@y.ro"), TWOPERFORMANT_PASSWORD_B64: b("p w'\"="), TWOPERFORMANT_USER_KEY_B64: "" })).toEqual({
      email: "x@y.ro",
      password: "p w'\"=",
      userKey: null,
    });
    expect(tpCredentialsFromEnv({})).toBeNull();
  });
});

describe("2Performant API source", () => {
  it("recognizes API source urls", () => {
    expect(tpApiSource("https://api.2performant.com/affiliate/product_feeds/2746/products?program=411")).toEqual({ feedId: 2746, programId: 411 });
    expect(tpApiSource("https://api.2performant.com/affiliate/product_feeds/2746/products")).toBeNull();
    expect(tpApiSource("https://evil.example/affiliate/product_feeds/1/products?program=1")).toBeNull();
    expect(tpApiSource("https://feeds.2performant.com/x.csv")).toBeNull();
  });

  const live = (prid: string, url: string, extra: Record<string, unknown> = {}) => ({
    id: 17560814370, prid, active: true, title: "Aparat Smeg SKC01BLM", category: "Utile in bucatarie", subcategory: "",
    brand: "Smeg", unique_code: "x", price: "699.99", old_price: "799.99", caption: null,
    structured_image_urls: ["https://img.example.ro/1.jpg"], url, description: "d", gtin: "8017709300456", ...extra,
  });

  it("maps live rows, builds the quicklink, skips repeated product URLs, drops inactive rows in normalize", async () => {
    const pages = [
      { items: [live("1", "https://shop.example.ro/a"), live("2", "https://shop.example.ro/a")], page: 1, pages: 2 },
      { items: [live("3", "https://shop.example.ro/b", { active: false })], page: 2, pages: 2 },
    ];
    const stats = emptyTpStats();
    const out = [];
    for await (const ev of readTwoPerformantApi({ feedProducts: async (_f, p) => pages[p - 1]! }, 2746, { affCode: "aff1", programCode: "prog1" }, {}, { stats })) out.push(ev);
    expect(out).toHaveLength(2);
    expect(stats).toEqual({ pages: 2, duplicateLinks: 1 });
    const o = "offer" in out[0]! ? out[0].offer : null;
    expect(o).toMatchObject({ id: "1", title: "Aparat Smeg SKC01BLM", brand: "Smeg", gtin: "8017709300456", price: "699.99", oldPrice: "799.99", category: ["Utile in bucatarie"], url: "https://shop.example.ro/a", imageUrl: "https://img.example.ro/1.jpg" });
    expect(o?.affiliateUrl).toBe(quicklink("aff1", "prog1", "https://shop.example.ro/a"));
    const n0 = normalizeOffer(o!, { affiliate: true, allowedCurrencies: ["RON"] });
    expect(n0).toMatchObject({ ok: true, offer: { price: 699.99, gtin: "8017709300456" } });
    const inactive = "offer" in out[1]! ? normalizeOffer(out[1].offer, { affiliate: true, allowedCurrencies: ["RON"] }) : null;
    expect(inactive).toMatchObject({ ok: false, skip: true });
  });

  it("fails the run on an empty page inside the range", async () => {
    const run = async () => {
      for await (const _ of readTwoPerformantApi({ feedProducts: async (_f, p) => ({ items: p === 1 ? [live("1", "https://s.example.ro/1")] : [], page: p, pages: 3 }) }, 1, { affCode: "a", programCode: "p" })) void _;
    };
    await expect(run()).rejects.toThrow("page 2 of 3 is empty");
  });
});

describe("2Performant review fixes", () => {
  const signedIn = { status: 200, body: { user: { role: "affiliate", unique_code: "aff1" } }, headers: session("t1") };

  it("a products answer without a page count fails the run instead of stopping after one page", async () => {
    const { impl } = mockFetch([signedIn, { status: 200, body: { products: [{ prid: "1", url: "https://s.example.ro/1", price: 5.125 }] } }]);
    const c = new TwoPerformantClient(creds, { fetchImpl: impl, minIntervalMs: 0 });
    expect((await c.feedProducts(1, 1, 20)).pages).toBeNaN();
    const { impl: impl2 } = mockFetch([signedIn, { status: 200, body: { products: [{ prid: "1", url: "https://s.example.ro/1" }] } }]);
    const c2 = new TwoPerformantClient(creds, { fetchImpl: impl2, minIntervalMs: 0 });
    const run = async () => {
      for await (const _ of readTwoPerformantApi(c2, 1, { affCode: "a", programCode: "p" })) void _;
    };
    await expect(run()).rejects.toThrow("has no page count");
  });

  it("numeric prices keep two decimals", async () => {
    const out = [];
    for await (const ev of readTwoPerformantApi(
      { feedProducts: async () => ({ items: [{ prid: "1", url: "https://s.example.ro/1", price: 5.125, old_price: 1299 }], page: 1, pages: 1 }) },
      1,
      { affCode: "a", programCode: "p" },
    ))
      out.push(ev);
    const o = "offer" in out[0]! ? out[0].offer : null;
    expect(o).toMatchObject({ price: "5.13", oldPrice: "1299" });
  });

  it("finds the program a feed belongs to", async () => {
    const { impl, calls } = mockFetch([
      signedIn,
      { status: 200, body: { product_feeds: [{ id: 2746, name: "f", program: { id: 411 } }], metadata: { pagination: { pages: 1 } } } },
      { status: 200, body: { product_feeds: [], metadata: { pagination: { pages: 1 } } } },
    ]);
    const c = new TwoPerformantClient(creds, { fetchImpl: impl, minIntervalMs: 0 });
    expect(await c.feedProgram(2746, 411)).toBe(411);
    expect(calls[1]!.url).toContain("filter%5Bprogram_id%5D=411");
    expect(await c.feedProgram(2746, 999)).toBeNull();
  });

  it("an abort ends a rate-limit pause", async () => {
    const ac = new AbortController();
    const { impl } = mockFetch([signedIn, { status: 429, body: {} }]);
    const c = new TwoPerformantClient(creds, { fetchImpl: impl, minIntervalMs: 0, signal: ac.signal });
    const p = c.feedProducts(1, 1, 20).catch((e: Error) => e);
    setTimeout(() => ac.abort(), 20);
    expect(String(await p)).toContain("aborted");
  });
});
