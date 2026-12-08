import { expect, test } from "./helpers/fixtures";
import { createUser, deleteUser, rest, type TestUser } from "./helpers/api";
import { signInWithCode } from "./helpers/ui";

// Human-style edge cases on account, alerts and favorites: a price copied from the page, keyboard only, English
// account pages, an expired session in the middle of a form, and no horizontal scrolling at 375 px.

const users: TestUser[] = [];
let slug = "";
test.beforeAll(async () => {
  const [p] = await rest<{ slug: string }[]>("products?select=slug&status=eq.active&offer_count=gte.1&order=id&limit=1");
  slug = p.slug;
});
test.afterAll(async () => {
  for (const u of users) await deleteUser(u.id);
});
async function newUser(prefix: string) {
  const u = await createUser(prefix);
  users.push(u);
  return u;
}

test("alert: a price copied from the page is accepted; keyboard only", async ({ page }) => {
  const u = await newUser("edge-alert");
  await signInWithCode(page, u.email);
  await page.goto(`/ro/p/${slug}`);
  const open = page.getByRole("button", { name: "Anunță-mă când scade prețul" });
  await open.focus();
  await page.keyboard.press("Enter");
  const target = page.getByLabel("Preț țintă (lei)");
  await expect(target).toBeVisible();
  await target.focus();
  await page.keyboard.press("ControlOrMeta+a"); // the field is prefilled with a suggestion
  await page.keyboard.type("1.234,50 lei"); // exactly how prices are shown
  await page.keyboard.press("Enter"); // submits the form
  await expect(page.getByText("Alertă activă la 1.234,50 lei")).toBeVisible();
  const rows = await rest<{ target_price: string }[]>(`price_alerts?select=target_price&user_id=eq.${u.id}`);
  expect(rows.map((r) => Number(r.target_price))).toEqual([1234.5]);
});

test("expired session in the middle of a form: no crash, back to sign-in", async ({ page, context }) => {
  const u = await newUser("edge-expired");
  await signInWithCode(page, u.email);
  await page.goto(`/ro/p/${slug}`);
  await page.getByRole("button", { name: "Anunță-mă când scade prețul" }).click();
  await page.getByLabel("Preț țintă (lei)").fill("100");
  await context.clearCookies(); // session gone (expired / signed out in another tab)
  await page.getByRole("button", { name: "Salvează alerta" }).click();
  // Either an inline "sign in again" message or a redirect to sign-in; never an error page, never a saved alert.
  await expect(page.getByText(/autentific/i).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: /Ceva nu a mers|eroare/i })).toHaveCount(0);
  expect(await rest<unknown[]>(`price_alerts?select=id&user_id=eq.${u.id}`)).toHaveLength(0);
  await page.goto("/ro/cont/favorite");
  await expect(page).toHaveURL(/\/ro\/autentificare/);
});

test("English account pages and 375 px without horizontal scrolling", async ({ page }) => {
  const u = await newUser("edge-en");
  await signInWithCode(page, u.email);
  await page.setViewportSize({ width: 375, height: 800 });
  for (const path of ["/en/cont", "/en/cont/alerte", "/en/cont/favorite", "/en/cont/istoric", `/en/p/${slug}`, "/en/reduceri"]) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    // No Romanian text left on English pages ("Română" in the language picker is the endonym, on purpose).
    expect((await page.locator("main").innerText()).replace(/Română/g, "")).not.toMatch(/[ăâîșț]/i);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(1);
  }
});

test("approved review with HTML, emoji, newlines and a very long word renders safely at 375 px", async ({ page }) => {
  const u = await newUser("edge-review");
  const run = Date.now().toString(36);
  const [m] = await rest<{ id: number; slug: string }[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-rev-edge-${run}`, name: `E2E RevEdge ${run}`, website: "https://shop.example" },
  });
  try {
    const long = "x".repeat(300);
    const body = `Primul rând <img src=x onerror="window.__xss=1"> 😀🛒\nAl doilea rând ${long}`;
    await rest("reviews", {
      method: "POST",
      json: { merchant_id: m.id, user_id: u.id, rating: 4, title: "<b>Titlu</b> ✓", body, status: "approved" },
    });
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`/ro/magazin/${m.slug}`);
    const main = page.locator("main");
    await expect(main).toContainText("Primul rând <img src=x");
    await expect(main).toContainText("<b>Titlu</b> ✓");
    await expect(main).toContainText("😀🛒");
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await expect(page.locator("main img[src='x']")).toHaveCount(0);
    await expect(page.getByRole("img", { name: "4 din 5 stele" })).toBeVisible(); // stars have a text alternative
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  } finally {
    await rest(`merchants?id=eq.${m.id}`, { method: "DELETE" }).catch(() => undefined);
  }
});
