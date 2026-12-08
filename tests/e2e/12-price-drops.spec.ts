import { expect, test } from "./helpers/fixtures";
import { rest } from "./helpers/api";
import { ANON_KEY, API_URL } from "./helpers/env";

// Price drops (home page + /reduceri, DECISIONS "Price drops"): only Omnibus reductions of the product's best offer,
// never a shop's old_price alone, never a drop older than 30 days. Own fixtures, deleted in afterAll.

const RUN = Date.now().toString(36);
const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
const created = { merchants: [] as number[], products: [] as number[], category: 0, smallOffer: 0 };
const CAT = `e2e-drops-${RUN}`;
const title = (k: string) => `E2E Drop ${k} ${RUN}`;

type Row = { id: number };

test.beforeAll(async () => {
  const [m1] = await rest<Row[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-drop-a-${RUN}`, name: `E2E DropShop ${RUN}`, website: "https://shop.example" },
  });
  const [m2] = await rest<Row[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-drop-b-${RUN}`, name: `E2E OtherShop ${RUN}`, website: "https://shop.example" },
  });
  const [m3] = await rest<Row[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-drop-off-${RUN}`, name: `E2E ClosedShop ${RUN}`, website: "https://shop.example", is_active: false },
  });
  created.merchants.push(m1.id, m2.id, m3.id);
  // Own category: the assertions filter by it, so real drops on DEV never push the fixtures off page 1.
  const [cat] = await rest<Row[]>("categories", {
    method: "POST",
    json: { slug: CAT, name_ro: `E2E Reduceri ${RUN}`, name_en: `E2E Drops ${RUN}` },
  });
  created.category = cat.id;
  const product = async (k: string) => {
    const [p] = await rest<Row[]>("products", {
      method: "POST",
      json: { slug: `e2e-drop-${k.toLowerCase()}-${RUN}`, title: title(k), category_id: cat.id },
    });
    created.products.push(p.id);
    return p.id;
  };
  const offer = async (pid: number, mid: number, key: string, o: Record<string, unknown>) => {
    const [r] = await rest<Row[]>("offers", {
      method: "POST",
      json: {
        merchant_id: mid,
        product_id: pid,
        external_id: `${key}-${RUN}`,
        title: `Drop offer ${key}`,
        url: `https://shop.example/${key}`,
        availability: "in_stock",
        ...o,
      },
    });
    return r.id;
  };
  const hist = (offerId: number, pid: number, price: number, ago: number) =>
    rest("price_history", {
      method: "POST",
      json: { offer_id: offerId, product_id: pid, price, availability: "in_stock", recorded_at: iso(ago) },
    });

  // Big: 200 -> 100 two days ago (50 %), tracked 40 days. Listed.
  const big = await product("Big");
  const b = await offer(big, m1.id, "big", { price: 100, first_seen_at: iso(40) });
  await hist(b, big, 200, 40);
  await hist(b, big, 100, 2);
  // Small: 100 -> 90 one hour ago (10 %), tracked 5 days before the drop. Listed, partial label.
  const small = await product("Small");
  const s = await offer(small, m1.id, "small", { price: 90, first_seen_at: iso(5.05) });
  await hist(s, small, 100, 5.05);
  await hist(s, small, 90, 0.04);
  created.smallOffer = s;
  // NotBest: reduced 300 -> 250, but another shop sells it for 240. Not listed.
  const notBest = await product("NotBest");
  const nb = await offer(notBest, m1.id, "nb", { price: 250, first_seen_at: iso(20) });
  await hist(nb, notBest, 300, 20);
  await hist(nb, notBest, 250, 1);
  await offer(notBest, m2.id, "nb2", { price: 240, first_seen_at: iso(20) });
  // OldPrice: only a feed old_price, no history of a higher price. Not listed.
  const oldPrice = await product("OldPrice");
  const op = await offer(oldPrice, m1.id, "op", { price: 50, old_price: 99, first_seen_at: iso(10) });
  await hist(op, oldPrice, 50, 10);
  // Stale: dropped 45 days ago. Not listed.
  const stale = await product("Stale");
  const st = await offer(stale, m1.id, "st", { price: 70, first_seen_at: iso(90) });
  await hist(st, stale, 140, 90);
  await hist(st, stale, 70, 45);
  // OutOfStock: real drop but out of stock. Not listed.
  const oos = await product("OutOfStock");
  const os = await offer(oos, m1.id, "oos", { price: 60, availability: "out_of_stock", first_seen_at: iso(40) });
  await hist(os, oos, 120, 40);
  await hist(os, oos, 60, 3);
  // Tiny: 100 -> 99.10 (0.9 %, below the 1 % threshold). Not listed.
  const tiny = await product("Tiny");
  const ti = await offer(tiny, m1.id, "tiny", { price: 99.1, first_seen_at: iso(40) });
  await hist(ti, tiny, 100, 40);
  await hist(ti, tiny, 99.1, 2);
  // Closed: real drop at an inactive shop. Not listed.
  const closed = await product("Closed");
  const cl = await offer(closed, m3.id, "closed", { price: 50, first_seen_at: iso(40) });
  await hist(cl, closed, 100, 40);
  await hist(cl, closed, 50, 2);
  // The drop set is materialized every 15 minutes (migration 0064): rebuild it now.
  expect(await rest<number>("rpc/refresh_price_drop_set", { method: "POST", json: {} })).toBeGreaterThanOrEqual(2);
});

test.afterAll(async () => {
  for (const p of created.products) await rest(`products?id=eq.${p}`, { method: "DELETE" }).catch(() => undefined);
  for (const m of created.merchants) await rest(`merchants?id=eq.${m}`, { method: "DELETE" }).catch(() => undefined);
  if (created.category) await rest(`categories?id=eq.${created.category}`, { method: "DELETE" }).catch(() => undefined);
});

const mine = (page: import("@playwright/test").Page) => page.getByTestId("drop").filter({ hasText: `${RUN}` });

test("/reduceri lists only Omnibus reductions of the best offer, with sort and labels", async ({ page }) => {
  await page.goto(`/ro/reduceri?categorie=${CAT}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reduceri");
  await expect(page.getByText("2 reduceri", { exact: true })).toBeVisible();
  await expect(mine(page)).toHaveCount(2);
  const big = mine(page).filter({ hasText: title("Big") });
  await expect(big).toContainText("−50%");
  await expect(big).toContainText("Cel mai mic preț din ultimele 30 de zile: 200,00 lei");
  const small = mine(page).filter({ hasText: title("Small") });
  await expect(small).toContainText("−10%");
  await expect(small).toContainText(/ultimele 5 zile \(de când urmărim oferta\)/);
  // Default order: newest drop first (Small dropped an hour ago, Big two days ago).
  await expect(mine(page).first()).toContainText(title("Small"));

  await page.getByLabel("Ordonează").selectOption("percent");
  await expect(page).toHaveURL(new RegExp(`categorie=${CAT}&sort=percent`));
  await expect(mine(page).first()).toContainText(title("Big"));

  // A category without the fixtures: none of them, and the empty state when nothing else matches.
  await page.goto("/ro/reduceri?categorie=nu-exista-e2e");
  await expect(mine(page)).toHaveCount(0);
  await expect(page.getByText("Nicio reducere în această categorie acum.")).toBeVisible();
});

test("home page shows the same drops and links to /reduceri; English page", async ({ page }) => {
  await page.goto("/ro");
  await expect(page.getByRole("heading", { name: "Reduceri recente" })).toBeVisible();
  await expect(mine(page).filter({ hasText: title("Small") })).toHaveCount(1);
  await expect(mine(page).filter({ hasText: title("OldPrice") })).toHaveCount(0);
  await page.getByRole("link", { name: "Toate reducerile" }).click();
  await expect(page).toHaveURL(/\/ro\/reduceri$/);

  await page.goto(`/en/reduceri?categorie=${CAT}&sort=price_asc&pagina=99`);
  await expect(page).toHaveURL(new RegExp(`/en/reduceri\\?categorie=${CAT}&sort=price_asc$`)); // out of range -> last page
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Price drops");
  await expect(mine(page).first()).toContainText(title("Small")); // 90 lei < 100 lei
});

test("Atom feed of /reduceri: same reductions and Omnibus wording, linked from the page", async ({ page, request }) => {
  const res = await request.get("/ro/reduceri/atom.xml");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("application/atom+xml");
  const xml = await res.text();
  expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="ro">');
  const entry = (k: string) => xml.split("<entry>").find((e) => e.includes(title(k))) ?? "";
  expect(entry("Big")).toContain("−50%");
  expect(entry("Big")).toContain("Cel mai mic preț din ultimele 30 de zile: 200,00");
  expect(entry("Small")).toMatch(/ultimele 5 zile \(de când urmărim oferta\)/);
  expect(entry("Big")).toMatch(/href="https?:\/\/[^"]+\/ro\/p\/e2e-drop-big-/);
  expect(entry("Big")).not.toMatch(/utm_|[?&]ref=/);
  // Not reductions by our rule: never in the feed.
  expect(entry("OldPrice")).toBe("");
  // Newest drop first, as on the page.
  expect(xml.indexOf(title("Small"))).toBeLessThan(xml.indexOf(title("Big")));

  const en = await (await request.get("/en/reduceri/atom.xml")).text();
  expect(en).toContain('xml:lang="en"');
  expect(en).toContain("Lowest price in the last 30 days");
  expect((await request.get("/de/reduceri/atom.xml")).status()).toBe(404);

  await page.goto("/ro/reduceri");
  await expect(page.locator('link[rel="alternate"][type="application/atom+xml"]')).toHaveAttribute("href", /\/ro\/reduceri\/atom\.xml$/);
  await expect(page.getByRole("link", { name: /Urmărește reducerile/ })).toHaveAttribute("href", "/ro/reduceri/atom.xml");
});

test("category page links to its price drops; the drops page keeps that category selected", async ({ page }) => {
  await page.goto(`/ro/c/${CAT}`);
  const link = page.getByTestId("category-drops");
  await expect(link).toHaveText(`2 reduceri de preț în E2E Reduceri ${RUN}`);
  await link.click();
  await expect(page).toHaveURL((u) => u.pathname === "/ro/reduceri" && u.search === `?categorie=${CAT}`);
  await expect(page.getByLabel("Categorie")).toHaveValue(CAT);
  await expect(mine(page)).toHaveCount(2);
  await page.goto(`/en/c/${CAT}`);
  await expect(page.getByTestId("category-drops")).toHaveText(`2 price drops in E2E Drops ${RUN}`);
});

test("home page: categories with the most current drops link to the filtered drops page", async ({ page }) => {
  test.setTimeout(240_000);
  // The list is cached for 60 s (stale-while-revalidate): reload until the fixtures' category shows up.
  const link = page.getByTestId("drop-categories").getByRole("link", { name: `E2E Reduceri ${RUN} (2)` });
  await expect
    .poll(
      async () => {
        await page.goto("/ro");
        return link.count();
      },
      { timeout: 200_000, intervals: [5_000, 10_000, 20_000] },
    )
    .toBe(1);
  await expect(link).toHaveAttribute("href", `/ro/reduceri?categorie=${CAT}`);
  await link.click();
  await expect(mine(page)).toHaveCount(2);
});

test("the drop set is not callable by anon; a changed price leaves the list before the next refresh", async ({ page }) => {
  for (const fn of ["price_drops_rows", "refresh_price_drop_set"]) {
    const res = await fetch(`${API_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, "Content-Type": "application/json" },
      body: "{}",
    });
    expect(res.ok, fn).toBe(false);
  }
  // Small goes 90 -> 95 -> 90 (A -> B -> A): same price as in the set, but a new price period. Not listed any more.
  const small = created.products[1];
  await rest(`offers?id=eq.${created.smallOffer}`, { method: "PATCH", json: { price: 95 } });
  await page.goto(`/ro/reduceri?categorie=${CAT}`);
  await expect(mine(page)).toHaveCount(1);
  await rest("price_history", {
    method: "POST",
    json: { offer_id: created.smallOffer, product_id: small, price: 95, availability: "in_stock", recorded_at: iso(0.02) },
  });
  await rest("price_history", {
    method: "POST",
    json: { offer_id: created.smallOffer, product_id: small, price: 90, availability: "in_stock", recorded_at: iso(0.01) },
  });
  await rest(`offers?id=eq.${created.smallOffer}`, { method: "PATCH", json: { price: 90 } });
  await page.goto(`/ro/reduceri?categorie=${CAT}`);
  await expect(mine(page)).toHaveCount(1);
});
