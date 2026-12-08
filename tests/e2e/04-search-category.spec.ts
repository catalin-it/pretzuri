import { expect, test } from "./helpers/fixtures";
import { rest } from "./helpers/api";

// Search + category listings: sort, price filters (valid / inverted / negative / non-numeric), brand and shop
// filters, spec filters, pagination, empty state, XSS-safe query echo.

/** "de la 2.799,00 lei" -> 2799 (ro) */
function priceOf(text: string): number {
  const m = text.match(/(\d{1,3}(?:\.\d{3})*,\d{2})/);
  if (!m) throw new Error(`no price in "${text}"`);
  return Number(m[1].replace(/\./g, "").replace(",", "."));
}

async function cardPrices(page: import("@playwright/test").Page): Promise<number[]> {
  const cards = page.locator("main ul li", { has: page.locator("a[href*='/ro/p/']") });
  const texts = await cards.allInnerTexts();
  return texts.map(priceOf);
}

test("sort: every option orders correctly", async ({ page }) => {
  await page.goto("/ro/cautare?q=samsung");
  const sort = page.getByLabel("Ordonează");
  const options = await sort.locator("option").allInnerTexts();
  expect(options).toEqual(["Relevanță", "Preț crescător", "Preț descrescător", "Cele mai multe oferte", "Cele mai noi"]);

  await sort.selectOption("price_asc"); // auto-submits
  await expect(page).toHaveURL(/sort=price_asc/);
  const asc = await cardPrices(page);
  expect(asc.length).toBeGreaterThan(1);
  expect(asc).toEqual([...asc].sort((a, b) => a - b));

  await page.getByLabel("Ordonează").selectOption("price_desc");
  await expect(page).toHaveURL(/sort=price_desc/);
  const desc = await cardPrices(page);
  expect(desc).toEqual([...desc].sort((a, b) => b - a));

  await page.getByLabel("Ordonează").selectOption("offers");
  await expect(page).toHaveURL(/sort=offers/);
  await page.getByLabel("Ordonează").selectOption("newest");
  await expect(page).toHaveURL(/sort=newest/);
  await expect(page.getByLabel("Ordonează")).toHaveValue("newest");
  await expect(page.locator("main ul li a[href*='/ro/p/']").first()).toBeVisible();

  // Without a query there is no "relevance" option; invalid sort falls back silently.
  await page.goto("/ro/cautare?sort=bogus");
  await expect(page.getByLabel("Ordonează").locator("option")).toHaveCount(4);
  await expect(page.getByLabel("Ordonează")).toHaveValue("offers");
});

test("price filter: valid, inverted, negative, non-numeric, no match", async ({ page }) => {
  await page.goto("/ro/cautare?pret_min=1000&pret_max=3000");
  const prices = await cardPrices(page);
  expect(prices.length).toBeGreaterThan(0);
  for (const p of prices) {
    expect(p).toBeGreaterThanOrEqual(1000);
    expect(p).toBeLessThanOrEqual(3000);
  }
  const normalCount = await page.getByRole("status").first().innerText();

  // Inverted range is swapped, not an error.
  await page.goto("/ro/cautare?pret_min=3000&pret_max=1000");
  await expect(page.getByRole("status").first()).toHaveText(normalCount);

  // Negative and non-numeric values are ignored (same as no filter), never a 500.
  await page.goto("/ro/cautare");
  const all = await page.getByRole("status").first().innerText();
  for (const q of ["pret_min=-5", "pret_min=abc&pret_max=xyz", "pret_max=1e9999", "pret_min=%00", "pret_min=1,5.5.5"]) {
    const res = await page.goto(`/ro/cautare?${q}`);
    expect(res?.status(), q).toBe(200);
    await expect(page.getByRole("status").first(), q).toHaveText(all);
  }

  // Nothing that cheap: empty state with the "filtered" hint and a reset link.
  await page.goto("/ro/cautare?pret_min=0&pret_max=1");
  await expect(page.getByRole("heading", { name: "Nu am găsit produse" })).toBeVisible();
  await expect(page.getByText("Încearcă să elimini unele filtre")).toBeVisible();
  await page.getByRole("link", { name: "Șterge filtrele" }).click();
  await expect(page).toHaveURL(/\/ro\/cautare$/);
});

test("price form (UI): fill, apply, reset", async ({ page }) => {
  await page.goto("/ro/cautare");
  await page.getByLabel("Minim").fill("500");
  await page.getByLabel("Maxim").fill("2000");
  await page.getByRole("button", { name: "Aplică filtrele" }).click();
  await expect(page).toHaveURL(/pret_min=500&pret_max=2000/);
  for (const p of await cardPrices(page)) {
    expect(p).toBeGreaterThanOrEqual(500);
    expect(p).toBeLessThanOrEqual(2000);
  }
  await expect(page.getByLabel("Minim")).toHaveValue("500");
  await page.getByRole("link", { name: "Șterge filtrele" }).click();
  await expect(page.getByLabel("Minim")).toHaveValue("");
});

test("brand and shop filters", async ({ page }) => {
  await page.goto("/ro/cautare");
  const total = await page.getByRole("status").first().innerText();
  const brandBoxes = page.getByRole("group", { name: "Mărci" }).getByRole("checkbox");
  expect(await brandBoxes.count()).toBeGreaterThan(1);
  await brandBoxes.first().check();
  await page.getByRole("button", { name: "Aplică filtrele" }).click();
  await expect(page).toHaveURL(/brand=\d+/);
  await expect(page.getByRole("status").first()).not.toHaveText(total);
  await expect(page.getByRole("group", { name: "Mărci" }).getByRole("checkbox").first()).toBeChecked();

  await page.getByRole("link", { name: "Șterge filtrele" }).click();
  const shopBoxes = page.getByRole("group", { name: "Magazine" }).getByRole("checkbox");
  expect(await shopBoxes.count()).toBe(3);
  await shopBoxes.first().check();
  await page.getByRole("button", { name: "Aplică filtrele" }).click();
  await expect(page).toHaveURL(/magazin=\d+/);
  // Shop + brand together, bogus ids ignored.
  const res = await page.goto("/ro/cautare?brand=abc&magazin=-1,99999999999999999999");
  expect(res?.status()).toBe(200);
  const res2 = await page.goto("/ro/cautare?brand=999999");
  expect(res2?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Nu am găsit produse" })).toBeVisible();
});

test("pagination: page 2, clamping, bad page numbers", async ({ page }) => {
  const total = (await rest<{ id: number }[]>("products?select=id&status=eq.active&offer_count=gt.0")).length;
  test.skip(total <= 24, "catalog has a single page");
  await page.goto("/ro/cautare");
  const nav = page.getByRole("navigation", { name: "Pagini" });
  await expect(nav).toBeVisible();
  await expect(page.locator("main ul li a[href*='/ro/p/']")).toHaveCount(24);
  await nav.getByRole("link", { name: "Înainte" }).click();
  await expect(page).toHaveURL(/pagina=2/);
  await expect(nav.locator("[aria-current=page]")).toHaveText("2");
  await expect(page.locator("main ul li a[href*='/ro/p/']")).toHaveCount(total - 24);
  await nav.getByRole("link", { name: "Înapoi" }).click();
  await expect(page).not.toHaveURL(/pagina=/);
  for (const bad of ["0", "-3", "abc", "99999", "1.5"]) {
    const res = await page.goto(`/ro/cautare?pagina=${bad}`);
    expect(res?.status(), bad).toBe(200);
  }
});

test("empty state and hostile query are escaped", async ({ page }) => {
  await page.goto("/ro/cautare?q=zzzqqqxx");
  await expect(page.getByRole("heading", { name: "Nu am găsit produse" })).toBeVisible();
  await expect(page.getByText("Încearcă alte cuvinte")).toBeVisible();
  await expect(page.getByRole("status").first()).toHaveText("Niciun produs");

  const xss = `<img src=x onerror=alert(1)>"'%`;
  const res = await page.goto(`/ro/cautare?q=${encodeURIComponent(xss)}`);
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("<img src=x");
  expect(await page.locator("img[src='x']").count()).toBe(0);

  // Very long query is truncated, SQL-ish characters are harmless.
  for (const q of ["a".repeat(500), "'; drop table products; --", "%_\\", "ă î ș ț â"]) {
    const r = await page.goto(`/ro/cautare?q=${encodeURIComponent(q)}`);
    expect(r?.status(), q.slice(0, 20)).toBe(200);
  }
  // Diacritics-insensitive search.
  await page.goto("/ro/cautare?q=masina+de+spalat");
  await expect(page.locator("main ul li a[href*='/ro/p/']").first()).toBeVisible();
});

test("category pages: root, leaf, breadcrumb, spec filters, unknown path", async ({ page }) => {
  await page.goto("/ro/c/telefoane-tablete");
  await expect(page.getByRole("heading", { level: 1, name: /Telefoane/ })).toBeVisible();
  const sub = page.getByRole("navigation", { name: "Subcategorii" });
  await expect(sub.getByRole("link", { name: /Telefoane mobile/ })).toBeVisible();
  await sub.getByRole("link", { name: /Telefoane mobile/ }).click();
  await expect(page).toHaveURL(/\/ro\/c\/telefoane-tablete\/telefoane-mobile$/);
  await expect(page.getByRole("navigation", { name: /Breadcrumb|Navigare|Traseu/i })).toBeVisible();

  // Spec filter (perfumes carry "Concentratie": 2 EDP of 7 women's perfumes).
  await page.goto("/ro/c/parfumuri/parfumuri-femei");
  const before = await page.getByRole("status").first().innerText();
  const group = page.getByRole("group", { name: "Concentratie" });
  await expect(group).toBeVisible();
  await group.getByRole("checkbox", { name: /EDP/ }).check();
  await page.getByRole("button", { name: "Aplică filtrele" }).click();
  await expect(page).toHaveURL(/spec_Concentratie=EDP/);
  await expect(page.getByRole("status").first()).toHaveText("2 produse");
  expect(before).not.toBe("2 produse");
  await expect(group.getByRole("checkbox", { name: /EDP/ })).toBeChecked();

  // Category listing price filter + sort stay on the category path.
  await page.goto("/ro/c/telefoane-tablete/telefoane-mobile?sort=price_asc&pret_max=2000");
  for (const p of await cardPrices(page)) expect(p).toBeLessThanOrEqual(2000);

  // Unknown spec key / value: no 500, empty result.
  const res = await page.goto("/ro/c/telefoane-tablete/telefoane-mobile?spec_Nimic=x");
  expect(res?.status()).toBe(200);

  // Unknown path -> 404 (covered in 03 too), also deep and encoded.
  for (const u of ["/ro/c/nu-exista", "/ro/c/telefoane-tablete/nu-exista", "/ro/c/a/b/c/d/e/f/g/h"]) {
    expect((await page.goto(u))?.status(), u).toBe(404);
  }
});

test("english listing uses RON and English labels", async ({ page }) => {
  await page.goto("/en/cautare?q=samsung&sort=price_asc");
  await expect(page.getByLabel("Sort")).toBeVisible();
  const txt = await page.locator("main ul li").first().innerText();
  expect(txt).toMatch(/RON\s?[\d,]+\.\d{2}/);
});

test("search: word prefixes, typo fallback, operators keep their meaning", async ({ page }) => {
  const titles = async (q: string) => {
    await page.goto(`/ro/cautare?q=${encodeURIComponent(q)}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(q);
    return page.locator("main ul li a[href*='/ro/p/']").allInnerTexts();
  };
  // Prefix: "laptop" also finds laptops whose title lacks the word (category "Laptopuri"); "iphon" finds iPhones.
  const laptops = await titles("laptop");
  expect(laptops.some((t) => /MacBook/.test(t))).toBe(true);
  expect((await titles("iphon")).some((t) => /iPhone/.test(t))).toBe(true);
  // Typo fallback only when nothing matches exactly: "lapotp" finds laptops, "telefon" finds no TVs.
  expect((await titles("lapotp")).every((t) => /Laptop/i.test(t))).toBe(true);
  expect((await titles("lapotp")).length).toBeGreaterThan(0);
  const phones = await titles("telefon");
  expect(phones.length).toBeGreaterThan(0);
  expect(phones.some((t) => /Televizor/.test(t))).toBe(false);
  // -exclusion is not undone by the prefix match.
  const noChanel = await titles("parfum -chanel");
  expect(noChanel.length).toBeGreaterThan(0);
  for (const t of noChanel) expect(t).not.toMatch(/Chanel/);
  // Filters never trigger typo matches: an exact word with an impossible price gives no unrelated products.
  await page.goto("/ro/cautare?q=iphone&pret_max=1");
  await expect(page.locator("main ul li a[href*='/ro/p/']")).toHaveCount(0);
});

test("search suggestions: keyboard combobox, categories, fallback submit, API edge cases", async ({ page, request }) => {
  await page.goto("/ro");
  const box = page.getByRole("combobox", { name: "Caută un produs" });
  const list = page.getByRole("listbox", { name: "Sugestii" });
  await box.fill("iphone 15");
  await expect(list).toBeVisible();
  await expect(list.getByRole("option", { name: /Apple iPhone 15 128GB Negru/ })).toBeVisible();
  await expect(list.getByRole("option").first()).toContainText(/de la \d/);
  await box.press("ArrowDown");
  await expect(box).toHaveAttribute("aria-activedescendant", /.+/);
  const first = await list.getByRole("option").first().innerText();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/ro\/p\/apple-iphone-15/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(first.split("\n")[0]);

  // Category suggestion (diacritics-insensitive), Escape closes, Enter without a highlight submits the form.
  await box.fill("telefoane tab");
  await expect(list.getByRole("option", { name: /Telefoane & Tablete/ })).toBeVisible();
  await box.press("Escape");
  await expect(list).toBeHidden();
  await expect(box).toHaveAttribute("aria-expanded", "false");
  await box.fill("casa gradina");
  await expect(list.getByRole("option", { name: /Casă & Grădină/ })).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/ro\/cautare\?q=casa\+gradina$/);

  for (const q of ["a", "", "<script>alert(1)</script>", "' or 1=1 --", "😀😀", "x".repeat(300)]) {
    const res = await request.get(`/api/search/suggest?q=${encodeURIComponent(q)}&locale=xx`);
    expect(res.status(), q).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body.products), q).toBe(true);
    expect(res.headers()["x-robots-tag"]).toBe("noindex");
  }
  const en = await (await request.get("/api/search/suggest?q=phones&locale=en")).json();
  expect(en.categories.map((c: { name: string }) => c.name).join(" ")).toMatch(/Phones/);
});

test("category intro: catalog facts on the unfiltered first page only, meta description with the count", async ({ page }) => {
  await page.goto("/ro/c/telefoane-tablete");
  const intro = page.getByTestId("category-intro");
  await expect(intro).toContainText(/Compară prețurile la \d+ (de )?produse? din Telefoane & Tablete, de la \d+ (de )?magazine?\./);
  await expect(intro).toContainText(/Prețuri între [\d.]+,\d{2}\s+lei și [\d.]+,\d{2}\s+lei\./);
  const count = (await intro.innerText()).match(/la (\d+)/)?.[1];
  await expect(page.getByRole("status")).toContainText(`${count}`); // same total as the result count
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", new RegExp(`la ${count} (de )?produse? din Telefoane & Tablete`));

  await page.goto("/ro/c/telefoane-tablete?pret_min=1");
  await expect(page.getByTestId("category-intro")).toHaveCount(0);
  await page.goto("/en/c/telefoane-tablete");
  await expect(page.getByTestId("category-intro")).toContainText(/Compare prices for \d+ products? in Phones & Tablets from \d+ shops?\./);
});

test("availability filters: in stock only, free shipping; counts agree with the results; same-offer rule with shops", async ({ page }) => {
  type Facets = { total: number; in_stock: number; free_shipping: number };
  const facets = await rest<Facets>("rpc/search_facets", { method: "POST", json: {} });
  const total = async (args: Record<string, unknown>) =>
    Number((await rest<{ total_count: number }[]>("rpc/search_products", { method: "POST", json: { ...args, p_limit: 1 } }))[0]?.total_count ?? 0);
  const shown = async () => Number((await page.getByRole("status").first().innerText()).replace(/\D/g, ""));

  await page.goto("/ro/cautare");
  const group = page.getByRole("group", { name: "Disponibilitate" });
  await expect(group.getByRole("checkbox", { name: /Doar în stoc/ })).toBeVisible();
  // The labels show the facet counts.
  await expect(group.getByText(/Doar în stoc/)).toContainText(String(facets.in_stock));
  await expect(group.getByText(/Transport gratuit/)).toContainText(String(facets.free_shipping));

  await group.getByRole("checkbox", { name: /Doar în stoc/ }).check();
  await page.getByRole("button", { name: "Aplică filtrele" }).click();
  await expect(page).toHaveURL(/in_stoc=1/);
  expect(await shown()).toBe(facets.in_stock);
  await expect(page.getByRole("group", { name: "Disponibilitate" }).getByRole("checkbox", { name: /Doar în stoc/ })).toBeChecked();

  await page.goto("/ro/cautare?transport_gratuit=1");
  expect(await shown()).toBe(facets.free_shipping);
  await page.goto("/ro/cautare?in_stoc=1&transport_gratuit=1");
  expect(await shown()).toBe(await total({ p_in_stock: true, p_free_shipping: true }));

  // Shop + free shipping: the same offer must be free at that shop.
  const shops = await rest<{ id: number }[]>("merchants?select=id&is_active=eq.true&order=id");
  for (const s of shops) {
    const expected = await total({ p_merchant_ids: [s.id], p_free_shipping: true });
    await page.goto(`/ro/cautare?magazin=${s.id}&transport_gratuit=1`);
    if (expected === 0) await expect(page.getByRole("heading", { name: "Nu am găsit produse" })).toBeVisible();
    else expect(await shown()).toBe(expected);
  }
  // Anything but "1" is ignored; reset clears the filters.
  await page.goto("/ro/cautare?in_stoc=da&transport_gratuit=0");
  expect(await shown()).toBe(facets.total);
  await page.goto("/ro/cautare?in_stoc=1");
  await page.getByRole("link", { name: "Șterge filtrele" }).click();
  await expect(page).not.toHaveURL(/in_stoc/);
});

test("brand page: the brand's listed products, sort, brand param ignored, 404 for unknown; product page links to it", async ({ page, request }) => {
  const RUN = Date.now().toString(36);
  const [b] = await rest<{ id: number }[]>("brands", { method: "POST", json: { slug: `e2e-brand-${RUN}`, name: `E2E Brand ${RUN}` } });
  const [m] = await rest<{ id: number }[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-brandshop-${RUN}`, name: `E2E BrandShop ${RUN}`, website: "https://shop.example" },
  });
  const ids: number[] = [];
  try {
    for (const [k, price] of [["Cheap", 50], ["Dear", 150]] as const) {
      const [p] = await rest<{ id: number }[]>("products", {
        method: "POST",
        json: { slug: `e2e-brand-${k.toLowerCase()}-${RUN}`, title: `E2E Brand ${k} ${RUN}`, brand_id: b.id },
      });
      ids.push(p.id);
      await rest("offers", {
        method: "POST",
        json: { merchant_id: m.id, product_id: p.id, external_id: `${k}-${RUN}`, title: k, url: "https://shop.example/b", price, availability: "in_stock" },
      });
      // Listing columns are kept by the worker's stats refresh; set them for the fixture.
      await rest(`products?id=eq.${p.id}`, { method: "PATCH", json: { offer_count: 1, min_price: price, max_price: price } });
    }
    const cards = page.locator("main ul li", { has: page.locator("a[href*='/ro/p/']") });
    await page.goto(`/ro/brand/e2e-brand-${RUN}?brand=1`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Produse E2E Brand ${RUN}`);
    await expect(page.getByTestId("brand-intro")).toHaveText(`2 produse E2E Brand ${RUN}, cu ofertele magazinelor partenere.`);
    await expect(cards).toHaveCount(2);
    await page.goto(`/ro/brand/e2e-brand-${RUN}?sort=price_asc`);
    await expect(cards.first()).toContainText(`E2E Brand Cheap ${RUN}`);
    await page.goto(`/ro/brand/e2e-brand-${RUN}?sort=price_desc`);
    await expect(cards.first()).toContainText(`E2E Brand Dear ${RUN}`);
    expect((await request.get("/ro/brand/nu-exista-e2e")).status()).toBe(404);
    expect((await request.get("/ro/brand/Bad%20Slug")).status()).toBe(404);
    // Malformed percent-escapes: 400 from the proxy on every route (Next.js alone would answer 500).
    for (const u of ["/ro/brand/%E0%A4%A", "/ro/c/%E0%A4%A", "/ro/p/%E0%A4%A"]) expect((await request.get(u)).status(), u).toBe(400);

    await page.goto(`/ro/p/e2e-brand-cheap-${RUN}`);
    await page.getByTestId("brand-link").click();
    await expect(page).toHaveURL((u) => u.pathname === `/ro/brand/e2e-brand-${RUN}`);
    await page.goto(`/en/brand/e2e-brand-${RUN}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(`E2E Brand ${RUN} products`);
  } finally {
    if (ids.length) await rest(`products?id=in.(${ids.join(",")})`, { method: "DELETE" }).catch(() => undefined);
    await rest(`merchants?id=eq.${m.id}`, { method: "DELETE" }).catch(() => undefined);
    await rest(`brands?id=eq.${b.id}`, { method: "DELETE" }).catch(() => undefined);
  }
});

test("malformed URLs get a localized 400 page with a link home", async ({ request }) => {
  for (const [u, lang, title, home] of [
    ["/ro/p/%C0%AF", "ro", "Adresă greșită", 'href="/ro"'],
    ["/en/c/%FF", "en", "Bad address", 'href="/en"'],
  ] as const) {
    const res = await request.get(u);
    expect(res.status(), u).toBe(400);
    expect(res.headers()["content-type"]).toContain("text/html");
    expect(res.headers()["x-robots-tag"]).toBe("noindex");
    const html = await res.text();
    expect(html).toContain(`<html lang="${lang}">`);
    expect(html).toContain(title);
    expect(html).toContain(home);
  }
});

test("control characters in search and filter parameters never cause a server error", async ({ request }) => {
  for (const u of [
    "/ro/cautare?q=a%00b",
    "/ro/cautare?q=%01%7F",
    "/ro/cautare?q=telefon&spec_culoare=a%00",
    "/ro/cautare?q=telefon&spec_a%00=b",
    "/api/search/suggest?q=te%00lefon",
  ]) {
    expect((await request.get(u)).status(), u).toBe(200);
  }
});

test("empty search: categories to continue from; with filters, one link removes them", async ({ page }) => {
  await page.goto("/ro/cautare?q=zqxwvnimic");
  const empty = page.getByTestId("listing-empty");
  await expect(empty.getByRole("heading", { name: "Nu am găsit produse" })).toBeVisible();
  const cats = empty.getByRole("navigation", { name: "Sau alege o categorie:" }).getByRole("link");
  expect(await cats.count()).toBeGreaterThan(0);
  expect(await cats.count()).toBeLessThanOrEqual(8);
  await expect(cats.first()).toHaveAttribute("href", /^\/ro\/c\/[a-z0-9-]+$/);
  await expect(empty.getByRole("link", { name: "Caută fără filtre" })).toHaveCount(0);

  await page.goto("/ro/cautare?q=telefon&pret_min=999999998&in_stoc=1");
  await expect(empty.getByRole("navigation")).toHaveCount(0);
  await empty.getByRole("link", { name: "Caută fără filtre" }).click();
  await expect(page).toHaveURL((u) => u.pathname === "/ro/cautare" && u.search === "?q=telefon");
});
