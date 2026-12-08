import { expect, test } from "./helpers/fixtures";
import { signUp } from "./helpers/ui";

// Account flow on DEV: sign up (email code from Mailpit + password), favorite, price alert, data export,
// account deletion (cleans up the test user).
// Needs: E2E_MAILPIT_URL (default http://192.168.0.111:8425, LAN) and E2E_MAILPIT_PASS (NAS supabase/.env
// MAILPIT_UI_PASS; never commit it). Skipped when the password is not set.
test("sign up, favorite, price alert, export, delete account", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.test`;

  await signUp(page, email, "Parola-de-test-2026");
  await expect(page.getByRole("heading", { level: 1, name: "Contul meu" })).toBeVisible();

  // A product from search.
  await page.goto("/ro/cautare?q=samsung");
  const first = page.locator("main ul li a[href*='/ro/p/']").first();
  const title = (await first.innerText()).trim();
  await first.click();
  await expect(page).toHaveURL(/\/ro\/p\/[a-z0-9-]+$/);

  // Favorite: the product's own button (the similar products below have their own).
  const h1 = await page.getByRole("heading", { level: 1 }).innerText();
  await page.getByRole("button", { name: `Adaugă ${h1} la favorite`, exact: true }).click();
  await expect(page.getByRole("button", { name: `Scoate ${h1} din favorite`, exact: true })).toBeVisible();

  // Price alert by email.
  await page.getByRole("button", { name: "Anunță-mă când scade prețul" }).click();
  await page.getByLabel("Preț țintă (lei)").fill("1");
  await page.getByRole("button", { name: "Salvează alerta" }).click();
  await expect(page.getByRole("button", { name: "Modifică alerta de preț" })).toBeVisible();

  await page.goto("/ro/cont/favorite");
  await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
  await page.goto("/ro/cont/alerte");
  await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();
  await page.goto("/ro/cont/istoric");
  await expect(page.getByRole("link", { name: title, exact: true })).toBeVisible();

  // GDPR export (JSON download with the session cookie).
  const exp = await page.request.get("/api/account/export");
  expect(exp.status()).toBe(200);
  const data = (await exp.json()) as { account: { email: string }; favorites: unknown[]; price_alerts: unknown[] };
  expect(data.account.email).toBe(email);
  expect(data.favorites).toHaveLength(1);
  expect(data.price_alerts).toHaveLength(1);

  // Delete the account (also cleans up).
  await page.goto("/ro/cont");
  await page.getByLabel(/Scrie adresa de email/).fill(email);
  await page.getByRole("button", { name: "Șterge definitiv contul" }).click();
  await expect(page).toHaveURL(/\/ro$/);
  await page.goto("/ro/cont");
  await expect(page).toHaveURL(/\/ro\/autentificare/);
});
