import { expect, test } from "./helpers/fixtures";
import { rest } from "./helpers/api";

// Product page rules (ranking order, shipping label, affiliate marking, Omnibus), /go click redirect, compare.
// Uses a dedicated fixture product + merchants (created here, deleted in afterAll); the sample catalog is read-only.

const RUN = Date.now().toString(36);
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
const created = { merchants: [] as number[], productId: 0 };
let slug = "";
const ids: Record<string, number> = {};

type Row = { id: number };

test.beforeAll(async () => {
  slug = `e2e-fixture-${RUN}`;
  const [p] = await rest<Row[]>("products", { method: "POST", json: { slug, title: `E2E Fixture ${RUN}`, description: "Fixture text </script><b>bold</b>" } });
  created.productId = p.id;
  const mk = async (name: string) => {
    const [m] = await rest<Row[]>("merchants", {
      method: "POST",
      json: { slug: `e2e-${name.toLowerCase()}-${RUN}`, name: `E2E ${name} ${RUN}`, website: "https://shop.example" },
    });
    created.merchants.push(m.id);
    return m.id;
  };
  const offer = async (key: string, merchant: number, o: Record<string, unknown>) => {
    const [r] = await rest<Row[]>("offers", {
      method: "POST",
      json: {
        merchant_id: merchant,
        product_id: p.id,
        external_id: `${key}-${RUN}`,
        title: `Fixture offer ${key}`,
        url: `https://shop.example/${key}`,
        availability: "in_stock",
        ...o,
      },
    });
    ids[key] = r.id;
    return r.id;
  };
  const hist = (offerId: number, price: number, ago: number) =>
    rest("price_history", {
      method: "POST",
      json: { offer_id: offerId, product_id: p.id, price, availability: "in_stock", recorded_at: iso(ago) },
    });

  // A: affiliate, shipping unknown, full 30-day history 100 -> 80 (reduction 20 %); feed old_price must be ignored.
  const a = await offer("A", await mk("Alpha"), {
    price: 80,
    old_price: 150,
    affiliate_url: "https://track.example/a",
    first_seen_at: iso(45),
  });
  await hist(a, 120, 40);
  await hist(a, 100, 20);
  await hist(a, 80, 0.04);
  // B: free shipping, short history (5 days before the drop, which counts for the label): 100 -> 90 (partial label).
  const b = await offer("B", await mk("Beta"), { price: 90, shipping_cost: 0, first_seen_at: iso(5.05) });
  await hist(b, 100, 5.05);
  await hist(b, 90, 0.04);
  // C: feed claims old_price 200 but we have no history: no reduction may be shown.
  await offer("C", await mk("Gamma"), { price: 95, old_price: 200, first_seen_at: iso(1) });
  // Total 100 tie group: in-stock offers by name; the out-of-stock one last.
  await offer("D", await mk("Zeta"), { price: 85, shipping_cost: 15 });
  await offer("E", await mk("Aaa"), { price: 100, availability: "out_of_stock" });
  await offer("F", await mk("Bbb"), { price: 100 });
  await offer("G", await mk("Ccc"), { price: 100 });
  // H: inactive offer (never listed, /go must 404).
  await offer("H", await mk("Hidden"), { price: 10, is_active: false });
});

test.afterAll(async () => {
  if (created.productId) {
    await rest(`clicks?product_id=eq.${created.productId}`, { method: "DELETE" }).catch(() => undefined);
    await rest(`products?id=eq.${created.productId}`, { method: "DELETE" }).catch(() => undefined);
  }
  for (const m of created.merchants) await rest(`merchants?id=eq.${m}`, { method: "DELETE" }).catch(() => undefined);
});

const offerLis = (page: import("@playwright/test").Page) => page.getByTestId("offer");

test("offers: ranking order, tie rules, shipping label, affiliate marking, Omnibus", async ({ page }) => {
  await page.goto(`/ro/p/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`E2E Fixture ${RUN}`);
  const lis = offerLis(page);
  await expect(lis).toHaveCount(7); // H is inactive

  // Order: A 80, B 90, C 95, then total 100: in stock by merchant name (D total 100 = 85 + 15, F, G), out of stock last.
  const names = await lis.locator("a[href^='/ro/magazin/']").allInnerTexts();
  expect(names.map((n) => n.replace(` ${RUN}`, ""))).toEqual([
    "E2E Alpha",
    "E2E Beta",
    "E2E Gamma",
    "E2E Bbb",
    "E2E Ccc",
    "E2E Zeta",
    "E2E Aaa",
  ]);

  const a = lis.nth(0);
  await expect(a).toContainText("cost livrare nespecificat");
  await expect(a).toContainText("Link afiliat");
  expect(await a.getByRole("link", { name: /Vezi oferta/ }).getAttribute("rel")).toBe("sponsored nofollow noopener");
  // Omnibus: reference = our lowest of the previous 30 days (100), never the feed's old_price (150).
  await expect(a).toContainText("−20%");
  await expect(a).toContainText("100,00 lei");
  await expect(a).not.toContainText("150,00");
  await expect(a).toContainText("Cel mai mic preț din ultimele 30 de zile: 100,00 lei");

  const b = lis.nth(1);
  await expect(b).toContainText("Livrare gratuită");
  await expect(b).not.toContainText("Link afiliat");
  expect(await b.getByRole("link", { name: /Vezi oferta/ }).getAttribute("rel")).toBe("nofollow noopener");
  await expect(b).toContainText("−10%");
  await expect(b).toContainText(/ultimele 5 zile \(de când urmărim oferta\)/);

  const c = lis.nth(2);
  await expect(c).not.toContainText("−");
  expect(await c.locator("s").count()).toBe(0);
  await expect(c).not.toContainText("200,00");

  await expect(lis.nth(5)).toContainText("Total: 100,00 lei"); // D: 85 + 15 shipping
  await expect(lis.nth(5)).toContainText("Livrare: 15,00 lei");
  await expect(lis.nth(6)).toContainText("Stoc epuizat");

  await expect(page.locator("main").getByText("Comisioanele nu influențează ordinea")).toBeVisible();
  await page.getByRole("link", { name: "Cum ordonăm", exact: true }).click();
  await expect(page).toHaveURL(/\/ro\/cum-ordonam$/);
});

test("price chart, table toggle, headline price range, JSON-LD", async ({ page, request }) => {
  await page.goto(`/ro/p/${slug}`);
  const chart = page.getByRole("img", { name: /cel mai mic preț zilnic a variat/ });
  await expect(chart).toBeVisible();
  const toggle = page.getByText("Vezi datele ca tabel");
  await toggle.click();
  const table = page.getByRole("table", { name: "Modificările celui mai mic preț pe zi" });
  await expect(table).toBeVisible();
  expect(await table.locator("tbody tr").count()).toBeGreaterThan(1);
  // CSV of the period shown: the same daily minimums, machine-readable.
  const [dl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Descarcă datele perioadei afișate (CSV)" }).click(),
  ]);
  expect(dl.suggestedFilename()).toMatch(new RegExp(`^pretzuri-${slug}-\\d{4}-\\d{2}-\\d{2}_\\d{4}-\\d{2}-\\d{2}\\.csv$`));
  const csv = await (await import("node:fs/promises")).readFile((await dl.path())!, "utf8");
  const lines = csv.trim().split("\r\n");
  expect(lines[0]).toBe("date,lowest_total_price_ron");
  expect(lines.length).toBeGreaterThan(2);
  for (const l of lines.slice(1)) expect(l).toMatch(/^\d{4}-\d{2}-\d{2},\d+\.\d{2}$/);
  expect(lines[lines.length - 1]).toMatch(/,80\.00$/); // today's lowest total price
  await expect(page.locator("article p.text-lg")).toHaveText(/Între 80,00\s+lei și 100,00\s+lei \(7 oferte\)/);

  const html = await (await request.get(`/ro/p/${slug}`)).text();
  const blocks = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
  const product = blocks.find((b) => b["@type"] === "Product");
  expect(product).toBeTruthy();
  expect(product["@context"]).toBe("https://schema.org");
  expect(product.name).toBe(`E2E Fixture ${RUN}`);
  expect(product.offers["@type"]).toBe("AggregateOffer");
  expect(product.offers.priceCurrency).toBe("RON");
  expect(product.offers.lowPrice).toBe("80.00");
  expect(product.offers.highPrice).toBe("100.00");
  expect(product.offers.offerCount).toBe(7);
  expect(product.url).toContain(`/ro/p/${slug}`);
  expect(product.description).toBe("Fixture text </script><b>bold</b>"); // parsed back intact
  expect(html).not.toContain("Fixture text </script>"); // "<" escaped inside the script element
  const ld = async (path: string) =>
    [...(await (await request.get(path)).text()).matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map(
      (m) => JSON.parse(m[1]),
    );
  // Without offers: breadcrumb only, never a Product item lacking offers (invalid for Google).
  const bare = `e2e-bare-${RUN}`;
  const [bp] = await rest<Row[]>("products", { method: "POST", json: { slug: bare, title: `E2E Bare ${RUN}` } });
  try {
    const bareLd = await ld(`/ro/p/${bare}`);
    expect(bareLd.map((b) => b["@type"])).toEqual(["BreadcrumbList"]);
  } finally {
    await rest(`products?id=eq.${bp.id}`, { method: "DELETE" });
  }
  // Merchant page: visible breadcrumb + BreadcrumbList ending at the shop.
  const [m] = await rest<{ slug: string; name: string }[]>(`merchants?select=slug,name&id=eq.${created.merchants[0]}`);
  const crumbs = (await ld(`/ro/magazin/${m.slug}`)).find((b) => b["@type"] === "BreadcrumbList");
  expect(crumbs.itemListElement.map((i: { position: number; name: string }) => [i.position, i.name])).toEqual([
    [1, "Acasă"],
    [2, m.name],
  ]);
  expect(crumbs.itemListElement[1].item).toMatch(new RegExp(`/ro/magazin/${m.slug}$`));
  const home = await (await request.get("/ro")).text();
  const site = [...home.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)]
    .map((m) => JSON.parse(m[1]))
    .find((b) => b["@type"] === "WebSite");
  expect(site).toMatchObject({ name: "Pretzuri", inLanguage: "ro-RO" });
  expect(site.url).toMatch(/\/ro$/);
  expect(html).toMatch(new RegExp(`<link rel="canonical" href="[^"]*/ro/p/${slug}"`));
  expect(html).toMatch(new RegExp(`<link rel="alternate" hrefLang="en" href="[^"]*/en/p/${slug}"`));
  expect(html).toMatch(new RegExp(`<link rel="alternate" hrefLang="ro" href="[^"]*/ro/p/${slug}"`));
  expect(html).toMatch(/noindex/); // DEV
});

test("image loading: product image is high priority, first listing cards eager, the rest lazy, preconnect", async ({ page, request }) => {
  const [p] = await rest<{ slug: string }[]>("products?select=slug&image_path=not.is.null&offer_count=gt.0&limit=1");
  test.skip(!p, "no product with an image on DEV");
  // React sends preconnect() as an HTTP Link header.
  const res = await request.get(`/ro/p/${p.slug}`);
  expect(res.headersArray().filter((h) => h.name.toLowerCase() === "link").map((h) => h.value).join(", ")).toMatch(
    /<https:\/\/api[^>]*>; rel=preconnect/,
  );
  await page.goto(`/ro/p/${p.slug}`);
  const main = page.locator("main img").first();
  await expect(main).toHaveAttribute("fetchpriority", "high");
  await expect(main).toHaveAttribute("loading", "eager");

  // Card position decides (cards without an image show a placeholder instead of <img>).
  await page.goto("/ro/c/it-electronice");
  const cards = page.locator("main ul.grid > li");
  const n = await cards.count();
  test.skip(n < 5, "fewer than 5 listing cards");
  let checked = 0;
  for (let i = 0; i < n; i++) {
    const img = cards.nth(i).locator("img");
    if ((await img.count()) === 0) continue;
    await expect(img, `card ${i}`).toHaveAttribute("loading", i < 4 ? "eager" : "lazy");
    expect(await img.getAttribute("fetchpriority"), `card ${i}`).toBeNull();
    checked++;
  }
  expect(checked).toBeGreaterThan(0);
});

test("english product page", async ({ page }) => {
  await page.goto(`/en/p/${slug}`);
  await expect(page.getByTestId("offer").first()).toContainText("shipping cost not specified");
  await expect(page.getByTestId("offer").first()).toContainText("Affiliate link");
  await expect(page.getByTestId("offer").first()).toContainText(/RON\s?100\.00/);
  await expect(page.getByTestId("offer").first()).toContainText(/Lowest price in the last 30 days/i);
});

test("offers freshness: the latest feed confirmation among active offers, in Romania's time", async ({ page }) => {
  const rows = await rest<{ last_seen_at: string }[]>(
    `offers?select=last_seen_at&product_id=eq.${created.productId}&is_active=eq.true&order=last_seen_at.desc&limit=1`,
  );
  const fmt = (l: string) =>
    new Intl.DateTimeFormat(l, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Europe/Bucharest" }).format(
      new Date(rows[0].last_seen_at),
    );
  await page.goto(`/ro/p/${slug}`);
  await expect(page.getByTestId("offers-checked")).toHaveText(`Ofertele au fost actualizate ultima dată din feedurile magazinelor la ${fmt("ro-RO")}. Prețul final îl vezi pe site-ul magazinului.`);
  await page.goto(`/en/p/${slug}`);
  await expect(page.getByTestId("offers-checked")).toContainText(`on ${fmt("en-GB")}.`);
});

test("share button: Web Share API with the canonical URL; copy-link fallback with a status message", async ({ page }) => {
  // 1) Web Share available: called with the title and canonical URL, nothing is copied.
  await page.addInitScript(() => {
    const w = window as unknown as { __shared: unknown[]; __copied: string[] };
    w.__shared = [];
    w.__copied = [];
    Object.defineProperty(navigator, "share", { configurable: true, value: async (d: unknown) => void w.__shared.push(d) });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (s: string) => void w.__copied.push(s) },
    });
  });
  await page.goto(`/ro/p/${slug}`);
  await page.getByRole("button", { name: "Distribuie" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __shared: { url: string; title: string }[] }).__shared))
    .toEqual([{ title: `E2E Fixture ${RUN}`, url: expect.stringMatching(new RegExp(`/ro/p/${slug}$`)) }]);
  expect(await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual([]);
  await expect(page.getByRole("status").filter({ hasText: "copiat" })).toHaveCount(0);

  // 2) No Web Share (desktop): the link is copied and announced; a cancelled share sheet does nothing.
  const p2 = await page.context().newPage();
  await p2.addInitScript(() => {
    const w = window as unknown as { __copied: string[] };
    w.__copied = [];
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (s: string) => void w.__copied.push(s) },
    });
  });
  await p2.goto(`/en/p/${slug}`);
  await p2.getByRole("button", { name: "Share" }).click();
  await expect(p2.getByRole("status").filter({ hasText: "Link copied." })).toBeVisible();
  expect(await p2.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual([
    expect.stringMatching(new RegExp(`/en/p/${slug}$`)),
  ]);
  await p2.close();
});

test("/go: 302, no-store, noindex, click counted; invalid, unknown and inactive offers 404", async ({ request }) => {
  const count = async () => {
    const r = await rest<Row[]>(`clicks?select=id&offer_id=eq.${ids.A}`);
    return r.length;
  };
  const before = await count();
  const res = await request.get(`/go/${ids.A}?s=product`, { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(res.headers()["location"]).toBe("https://track.example/a"); // affiliate URL wins
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(res.headers()["x-robots-tag"]).toContain("noindex");
  expect(await count()).toBe(before + 1);

  // Plain offer goes to the shop URL; unknown source is stored as "other".
  const plain = await request.get(`/go/${ids.B}?s=%3Cscript%3E`, { maxRedirects: 0 });
  expect(plain.status()).toBe(302);
  expect(plain.headers()["location"]).toBe("https://shop.example/B");
  const rows = await rest<{ source: string; is_bot: boolean }[]>(`clicks?select=source,is_bot&offer_id=eq.${ids.B}`);
  expect(rows).toHaveLength(1);
  expect(rows[0].source).toBe("other");
  // Click rows carry no personal data columns.
  const cols = Object.keys((await rest<Record<string, unknown>[]>(`clicks?limit=1&offer_id=eq.${ids.B}`))[0]);
  expect(cols.sort()).toEqual(["clicked_at", "id", "is_bot", "merchant_id", "offer_id", "product_id", "source"]);

  for (const bad of [String(ids.H), "999999999999", "abc", "0", "-1", "1e3", "12345678901234567890"]) {
    const r = await request.get(`/go/${bad}`, { maxRedirects: 0 });
    expect(r.status(), bad).toBe(404);
    expect(r.headers()["cache-control"], bad).toContain("no-store");
    expect(r.headers()["x-robots-tag"], bad).toContain("noindex");
  }
  const inactiveClicks = await rest<Row[]>(`clicks?select=id&offer_id=eq.${ids.H}`);
  expect(inactiveClicks).toHaveLength(0);

  // Bots are stored but flagged.
  const bot = await request.get(`/go/${ids.C}`, { maxRedirects: 0, headers: { "user-agent": "Googlebot/2.1" } });
  expect(bot.status()).toBe(302);
  const botRow = await rest<{ is_bot: boolean }[]>(`clicks?select=is_bot&offer_id=eq.${ids.C}`);
  expect(botRow[0].is_bot).toBe(true);
});

test("compare: add, limit of 4, remove, persist, clear, compare page", async ({ page }) => {
  await page.goto("/ro/cautare");
  const toggles = page.getByRole("checkbox", { name: /^Adaugă .* la comparație$/ });
  await toggles.nth(0).check();
  const bar = page.getByRole("region", { name: "Comparație produse" });
  await expect(bar).toContainText("1 din 4 produse selectate");
  await expect(bar).toContainText("Alege cel puțin 2 produse.");
  await expect(bar.getByRole("link", { name: "Compară acum" })).toHaveCount(0);
  await toggles.nth(1).check();
  await expect(bar.getByRole("link", { name: "Compară acum" })).toBeVisible();
  await toggles.nth(2).check();
  await toggles.nth(3).check();
  await expect(bar).toContainText("4 din 4 produse selectate");
  await toggles.nth(4).evaluate((el) => (el as HTMLInputElement).click()); // the sticky bar may cover it
  await expect(page.getByText("Poți compara cel mult 4 produse.")).toBeVisible();
  await expect(bar).toContainText("4 din 4 produse selectate");
  await expect(toggles.nth(4)).not.toBeChecked();

  // Persists across reload and navigation.
  await page.reload();
  await expect(page.getByRole("region", { name: "Comparație produse" })).toContainText("4 din 4");
  // Remove one.
  await toggles.nth(0).uncheck();
  await expect(page.getByRole("region", { name: "Comparație produse" })).toContainText("3 din 4");

  await page.getByRole("link", { name: "Compară acum" }).click();
  await expect(page).toHaveURL(/\/ro\/comparare\?p=/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const table = page.getByRole("table");
  await expect(table.locator("thead th")).toHaveCount(4); // attribute column + 3 products
  await expect(table.getByRole("rowheader", { name: "Cel mai bun preț" })).toBeVisible();
  for (const cell of await table.locator("tbody tr").first().locator("td").allInnerTexts()) expect(cell).toMatch(/lei/);

  await page.getByRole("button", { name: "Golește" }).click();
  await expect(page.getByRole("region", { name: "Comparație produse" })).toHaveCount(0);
});

test("compare page: 1, 2, 4 products, bad and duplicate slugs", async ({ page }) => {
  const prods = await rest<{ slug: string }[]>("products?select=slug&status=eq.active&offer_count=gt.0&order=id&limit=6");
  const s = prods.map((p) => p.slug);
  const cols = async (qs: string) => {
    const res = await page.goto(`/ro/comparare${qs}`);
    expect(res?.status(), qs).toBe(200);
    return page.getByRole("table").locator("thead th").count();
  };
  expect(await cols(`?p=${s[0]},${s[1]}`)).toBe(3);
  expect(await cols(`?p=${s.slice(0, 4).join(",")}`)).toBe(5);
  expect(await cols(`?p=${s.slice(0, 6).join(",")}`)).toBe(5); // capped at 4
  expect(await cols(`?p=${s[0]},${s[0]},${s[1]}`)).toBe(3); // duplicates collapsed

  for (const qs of [`?p=${s[0]}`, "?p=", "?p=nu-exista,alt-nu-exista", `?p=${s[0]},nu-exista`, "?p=../../etc/passwd,<x>", "?p=A,B"]) {
    const res = await page.goto(`/ro/comparare${qs}`);
    expect(res?.status(), qs).toBe(200);
    await expect(page.getByText("Alege 2–4 produse")).toBeVisible();
  }
});

test("compare page: differences highlighted, lowest price marked, 'differences only' toggle", async ({ page }) => {
  const [m] = await rest<Row[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-cmp-${RUN}`, name: `E2E Cmp ${RUN}`, website: "https://shop.example" },
  });
  const mk = async (k: string, specs: Record<string, string>, price: number) => {
    const [p] = await rest<Row[]>("products", { method: "POST", json: { slug: `e2e-cmp-${k}-${RUN}`, title: `E2E Cmp ${k} ${RUN}`, specs } });
    await rest("offers", {
      method: "POST",
      json: { merchant_id: m.id, product_id: p.id, external_id: `cmp-${k}-${RUN}`, title: k, url: "https://shop.example/c", price },
    });
    return p.id;
  };
  const ids = [
    await mk("x", { RAM: "8 GB", Culoare: "Negru", Stocare: "128 GB" }, 1000),
    await mk("y", { RAM: " 8 gb", Culoare: "Alb", Baterie: "5000 mAh" }, 900),
  ];
  try {
    await page.goto(`/ro/comparare?p=e2e-cmp-x-${RUN},e2e-cmp-y-${RUN}`);
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(3 + 4); // 3 price rows + RAM, Culoare, Stocare, Baterie
    await expect(page.locator("tbody tr[data-differs]")).toHaveCount(3); // RAM equal (case/space ignored)
    await expect(page.getByText("Diferă 3 caracteristici din 4")).toBeVisible();
    await expect(page.getByRole("row", { name: /Culoare/ })).toContainText("(diferă)");
    await expect(page.getByRole("row", { name: /^RAM/ })).not.toContainText("diferă");
    const best = page.getByRole("row", { name: /Cel mai bun preț total/ });
    await expect(best.locator("td").nth(1)).toContainText("cel mai mic");
    await expect(best.locator("td").nth(0)).not.toContainText("cel mai mic");

    await page.getByRole("link", { name: "Arată doar diferențele" }).click();
    await expect(page).toHaveURL(/doar=diferente/);
    await expect(rows).toHaveCount(3 + 3);
    await page.getByRole("link", { name: "Arată toate caracteristicile" }).click();
    await expect(rows).toHaveCount(3 + 4);
  } finally {
    for (const id of ids) await rest(`products?id=eq.${id}`, { method: "DELETE" }).catch(() => undefined);
    await rest(`merchants?id=eq.${m.id}`, { method: "DELETE" }).catch(() => undefined);
  }
});

test("merchant page and static trust pages", async ({ page }) => {
  await page.goto(`/ro/magazin/megashop-test`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Megashop");
  // Delivery facts come from the shop's offers; Megashop's sample feed states no shipping cost at all.
  await expect(page.getByTestId("shipping-stats")).toContainText("nu au costul de livrare comunicat");
  await expect(page.getByTestId("shipping-stats")).not.toContainText("Livrare gratuită la");
  await page.goto(`/ro/magazin/casadigitala-test`);
  const stats = page.getByTestId("shipping-stats");
  await expect(stats).toContainText(/Livrare gratuită la \d+ din \d+ (de )?oferte/);
  await expect(stats).toContainText(/între \d.*lei și \d.*lei/);
  await expect(stats).toContainText("1-2 zile lucrătoare");
  await page.goto(`/en/magazin/casadigitala-test`);
  await expect(page.getByTestId("shipping-stats")).toContainText("1-2 working days");
  await page.goto("/ro/cum-ordonam");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("main")).toContainText(/pre[țt]ul total/i);
  await page.goto("/ro/despre-afiliere");
  await expect(page.locator("main")).toContainText(/afiliat/i);
});

test("merchant page lists the shop's products with THAT shop's price and shipping; pages past the end redirect", async ({ page }) => {
  // Fixture shops (beforeAll): Alpha 80 (shipping unknown), Beta 90 free shipping, Zeta 85 + 15 shipping.
  const shops = await rest<{ id: number; slug: string; name: string }[]>(
    `merchants?select=id,slug,name&id=in.(${created.merchants.join(",")})`,
  );
  const bySlug = (prefix: string) => shops.find((s) => s.slug.startsWith(`e2e-${prefix}-`))!;
  const card = () => page.getByTestId("shop-product").filter({ hasText: `E2E Fixture ${RUN}` });

  await page.goto(`/ro/magazin/${bySlug("beta").slug}`);
  await expect(page.getByRole("heading", { name: `Produse la ${bySlug("beta").name}` })).toBeVisible();
  await expect(card()).toContainText(/90,00\s+lei/); // not the product's lowest price (80)
  await expect(card()).toContainText("transport gratuit");
  // "Compară N oferte" follows products.offer_count (kept by the importer; the REST fixture may leave it at 0).
  const [{ offer_count }] = await rest<{ offer_count: number }[]>(`products?select=offer_count&slug=eq.${slug}`);
  if (offer_count > 1) await expect(card()).toContainText(`Compară ${offer_count} oferte`);
  else await expect(card()).not.toContainText("Compară");
  await expect(card().getByRole("link").first()).toHaveAttribute("href", `/ro/p/${slug}`);

  await page.goto(`/ro/magazin/${bySlug("zeta").slug}`);
  await expect(card()).toContainText(/85,00\s+lei/);
  await expect(card()).toContainText(/\+ 15,00\s+lei transport/);

  await page.goto(`/en/magazin/${bySlug("alpha").slug}`);
  await expect(page.getByRole("heading", { name: `Products at ${bySlug("alpha").name}` })).toBeVisible();
  await expect(card()).toContainText(/RON\s?80\.00/);
  await expect(card()).not.toContainText("shipping");

  // The hidden shop (inactive offer only) shows no products section; a page past the end goes back.
  await page.goto(`/ro/magazin/${bySlug("hidden").slug}`);
  await expect(page.getByTestId("shop-product")).toHaveCount(0);
  await page.goto(`/ro/magazin/${bySlug("beta").slug}?pagina=40`);
  await expect(page).toHaveURL(new RegExp(`/ro/magazin/${bySlug("beta").slug}(#produse)?$`));
});

test("similar products: same category, close title, not the product itself, separate from the offers", async ({ page }) => {
  const [p] = await rest<{ id: number; slug: string; category_id: number }[]>(
    "products?select=id,slug,category_id&slug=eq.apple-iphone-15-128gb-negru",
  );
  test.skip(!p, "demo product missing on DEV");
  const similar = await rest<{ slug: string; similarity: number }[]>("rpc/similar_products", {
    method: "POST",
    json: { p_product_id: p.id },
  });
  expect(similar.length).toBeGreaterThan(0);
  expect(similar.map((s) => s.slug)).not.toContain(p.slug);
  for (let i = 1; i < similar.length; i++) expect(similar[i - 1].similarity).toBeGreaterThanOrEqual(similar[i].similarity);
  const cats = await rest<{ category_id: number }[]>(`products?select=category_id&slug=in.(${similar.map((s) => s.slug).join(",")})`);
  expect(new Set(cats.map((c) => c.category_id))).toEqual(new Set([p.category_id]));

  await page.goto(`/ro/p/${p.slug}`);
  const section = page.getByTestId("similar-products");
  await expect(section.getByRole("heading", { name: "Produse similare" })).toBeVisible();
  await expect(section.getByRole("listitem")).toHaveCount(similar.length);
  await expect(section.getByRole("link", { name: /iPhone 15 256GB/ }).first()).toHaveAttribute("href", `/ro/p/${similar[0].slug}`);
  await expect(section.getByTestId("offer")).toHaveCount(0); // never mixed with offers
  // "Compare this product with" the closest matches (up to 3): the compare page with both products.
  const cmp = section.getByTestId("compare-with").getByRole("link");
  await expect(cmp).toHaveCount(Math.min(3, similar.length));
  await expect(cmp.first()).toHaveAttribute("href", `/ro/comparare?p=${p.slug},${similar[0].slug}`);
  await cmp.first().click();
  await expect(page.getByRole("table").locator("thead th")).toHaveCount(3);
  await page.goto(`/ro/p/${p.slug}`);

  // A product without a category (the fixture) has no section.
  await page.goto(`/ro/p/${slug}`);
  await expect(page.getByTestId("similar-products")).toHaveCount(0);
});

test("merchant page: lowest-price share uses the ranking key (total price), ties count for each shop", async ({ page }) => {
  // Fixture product: Alpha 80 (shipping unknown -> 80) is the lowest; Bbb 100 is not; Zeta 85 + 15 = 100 neither.
  await page.goto(`/ro/magazin/e2e-alpha-${RUN}`);
  await expect(page.getByTestId("price-stats")).toHaveText(
    "Din 1 produs vândut și de alte magazine de pe Pretzuri, are cel mai mic preț total la 1.",
  );
  await page.goto(`/ro/magazin/e2e-bbb-${RUN}`);
  await expect(page.getByTestId("price-stats")).toContainText("are cel mai mic preț total la 0.");
  await page.goto(`/en/magazin/e2e-alpha-${RUN}`);
  await expect(page.getByTestId("price-stats")).toHaveText("Lowest total price on 1 of 1 product also sold by other shops on Pretzuri.");
  // A shop whose only product is sold nowhere else shows nothing.
  await page.goto(`/ro/magazin/e2e-hidden-${RUN}`);
  await expect(page.getByTestId("price-stats")).toHaveCount(0);
});

test("compare page share: the URL carries the compared products (cleaned), the link is copied", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __copied: string[] };
    w.__copied = [];
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => void w.__copied.push(s) } });
  });
  const prods = await rest<{ slug: string }[]>("products?select=slug&status=eq.active&offer_count=gt.0&order=id&limit=2");
  const [a, b] = prods.map((p) => p.slug);
  // A duplicate and an unknown slug are dropped from the shared link.
  await page.goto(`/ro/comparare?p=${a},${b},${a},nu-exista-e2e&doar=diferente`);
  await page.getByRole("button", { name: "Distribuie" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Linkul a fost copiat." })).toBeVisible();
  const copied = await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied);
  expect(copied).toHaveLength(1);
  expect(copied[0].endsWith(`/ro/comparare?p=${a},${b}`)).toBe(true);
  // With fewer than two products there is nothing to share.
  await page.goto(`/ro/comparare?p=${a}`);
  await expect(page.getByRole("button", { name: "Distribuie" })).toHaveCount(0);
});
