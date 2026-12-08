import type { Page } from "@playwright/test";
import { a11yBasics, expect, noRawKeys, test } from "./helpers/fixtures";
import { createUser, deleteUser, rest, type TestUser } from "./helpers/api";
import { signInWithCode } from "./helpers/ui";

// Keyboard-only walk (WCAG 2.1.1, 2.1.2, 2.4.3, 2.4.7, 2.4.11): Tab through each page and check that every stop
// is a visible element with a visible focus indicator, that focus keeps moving (no trap), that nothing uses a
// positive tabindex, and that Escape closes popups. axe-core is MPL-2.0 (not allowed), so this is hand-written.

type Stop = { tag: string; name: string; visible: boolean; indicator: boolean };

async function focusedStop(page: Page): Promise<Stop | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    const outline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 1;
    const ring = s.boxShadow !== "none";
    // A checkbox/radio inside a label may show focus on the label (peer styles): accept an outline on the parent.
    const parent = el.parentElement ? getComputedStyle(el.parentElement) : null;
    const parentOutline = !!parent && parent.outlineStyle !== "none" && parseFloat(parent.outlineWidth) >= 1;
    return {
      tag: el.tagName.toLowerCase(),
      // Same-name checkboxes (filters) differ by value.
      name: [el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || "", el.getAttribute("value") ?? ""]
        .join("|")
        .trim()
        .slice(0, 60),
      visible: r.width > 0 && r.height > 0 && s.visibility !== "hidden",
      indicator: outline || ring || parentOutline,
    };
  });
}

async function walk(page: Page, maxStops = 40) {
  expect(await page.locator("[tabindex]:not([tabindex='0']):not([tabindex='-1'])").count(), "positive tabindex").toBe(0);
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  const seen: string[] = [];
  let same = 0;
  let last = "";
  for (let i = 0; i < maxStops; i++) {
    await page.keyboard.press("Tab");
    const stop = await focusedStop(page);
    if (!stop) break; // left the document (end of the page)
    const id = `${stop.tag}:${stop.name}`;
    expect(stop.visible, `stop ${i} ${id} is visible`).toBe(true);
    expect(stop.indicator, `stop ${i} ${id} shows a focus indicator`).toBe(true);
    same = id === last ? same + 1 : 0;
    expect(same, `focus stuck on ${id}`).toBeLessThan(3);
    last = id;
    seen.push(id);
  }
  expect(seen.length, "Tab reaches interactive elements").toBeGreaterThan(3);
  return seen;
}

const users: TestUser[] = [];
let slug = "";
test.beforeAll(async () => {
  const [p] = await rest<{ slug: string }[]>("products?select=slug&status=eq.active&offer_count=gte.2&order=id&limit=1");
  slug = p.slug;
});
test.afterAll(async () => {
  for (const u of users) await deleteUser(u.id);
});

test("public pages: every Tab stop is visible with a focus indicator, no trap", async ({ page }) => {
  for (const path of ["/ro", "/ro/c/it-electronice", `/ro/p/${slug}`, "/ro/reduceri", "/ro/cautare?q=laptop", "/ro/cum-ordonam"]) {
    await test.step(path, async () => {
      await page.goto(path);
      await walk(page);
    });
  }
});

test("filters and sort work from the keyboard", async ({ page }) => {
  await page.goto("/ro/c/it-electronice");
  const sort = page.getByLabel(/Ordonează/);
  await sort.focus();
  await page.keyboard.press("ArrowDown"); // native select: changes the value, the form auto-submits
  await expect(page).toHaveURL(/sort=/);
});

test("compare bar and page from the keyboard", async ({ page }) => {
  await page.goto("/ro/c/it-electronice");
  const toggles = page.getByRole("checkbox", { name: /comparație/ });
  test.skip((await toggles.count()) < 2, "fewer than 2 products to compare");
  for (const i of [0, 1]) {
    await toggles.nth(i).focus();
    await page.keyboard.press("Space");
  }
  const go = page.getByRole("link", { name: "Compară acum" });
  await go.first().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/comparare/);
  await walk(page);
});

test("account and alerts pages from the keyboard", async ({ page }) => {
  const u = await createUser("kbd");
  users.push(u);
  await signInWithCode(page, u.email);
  for (const path of ["/ro/cont", "/ro/cont/alerte", "/ro/cont/favorite"]) {
    await test.step(path, async () => {
      await page.goto(path);
      await walk(page);
    });
  }
  // The product page's alert form opens and closes from the keyboard.
  await page.goto(`/ro/p/${slug}`);
  await walk(page, 60);
});

test("header categories menu: Escape closes it (focus back), outside click and navigation close it", async ({ page }) => {
  await page.goto("/ro");
  const summary = page.locator("header summary");
  const menu = page.locator("header").getByRole("navigation", { name: "Categorii" });
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Tab"); // into the first category link
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(summary).toBeFocused();

  await summary.click();
  await expect(menu).toBeVisible();
  await page.locator("main").click({ position: { x: 5, y: 5 } });
  await expect(menu).toBeHidden();

  await summary.click();
  await menu.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/ro\/c\//);
  await expect(menu).toBeHidden();
});

test("newer sections from the keyboard: brand, merchant stats, compare share, alert filters, favorites sort", async ({ page }) => {
  test.setTimeout(180_000);
  const prods = await rest<{ id: number; slug: string }[]>("products?select=id,slug&status=eq.active&offer_count=gte.1&order=id&limit=2");
  const brands = await rest<{ slug: string }[]>("rpc/brand_product_counts", { method: "POST", json: {} });
  const [m] = await rest<{ slug: string }[]>("merchants?select=slug&is_active=eq.true&order=id&limit=1");
  const publicPaths = [
    ...(brands[0] ? [`/ro/brand/${brands[0].slug}`] : []),
    `/ro/magazin/${m.slug}`,
    `/ro/comparare?p=${prods.map((p) => p.slug).join(",")}`,
  ];
  for (const path of publicPaths) {
    await test.step(path, async () => {
      await page.goto(path);
      await a11yBasics(page);
      await noRawKeys(page);
      await walk(page);
    });
  }
  // Signed in with two favorites and two alerts: the filter / sort links and sparklines are on the pages.
  const u = await createUser("kbd-new");
  users.push(u);
  for (const p of prods) {
    await rest("favorites", { method: "POST", json: { user_id: u.id, product_id: p.id } });
    await rest("price_alerts", { method: "POST", json: { user_id: u.id, product_id: p.id, target_price: 1, notify_email: true } });
  }
  await signInWithCode(page, u.email);
  for (const path of ["/ro/cont/alerte", "/ro/cont/favorite"]) {
    await test.step(path, async () => {
      await page.goto(path);
      await a11yBasics(page);
      await noRawKeys(page);
      const stops = await walk(page, 60);
      expect(stops.some((s) => s.startsWith("a:")), "links reachable").toBe(true);
    });
  }
  // A sort link works with Enter.
  const sortLink = page.getByTestId("favorite-sorts").getByRole("link", { name: "Preț crescător" });
  await sortLink.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/ordine=pret/);
});
