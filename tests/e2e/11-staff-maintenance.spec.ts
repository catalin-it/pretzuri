import { expect, test } from "./helpers/fixtures";
import { createUser, deleteUser, rest, type TestUser } from "./helpers/api";
import { adminPage, createAdminSession, freshTotp, proxiedContext, type AdminSession } from "./helpers/admin";
import { signInWithPassword } from "./helpers/ui";

// Staff management (admin adds a moderator; the moderator sees only moderation pages) and maintenance mode
// (public pages answer 503 with the message, the admin area keeps working, the site comes back by itself).

/** "YYYY-MM-DDTHH:mm" in Romanian time for a datetime-local input. */
function bucharestLocal(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Bucharest",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const users: TestUser[] = [];
let admin: AdminSession;

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  admin = await createAdminSession(browser);
  users.push(admin.user);
});

test.afterAll(async () => {
  await rest("site_maintenance?id=eq.1", { method: "PATCH", json: { enabled: false, starts_at: null, ends_at: null } }).catch(
    () => undefined,
  );
  for (const u of users) await deleteUser(u.id);
});

async function waitStatus(request: import("@playwright/test").APIRequestContext, path: string, status: number) {
  // The proxy caches the maintenance status for 10 s.
  await expect
    .poll(async () => (await request.get(path, { maxRedirects: 0 })).status(), { timeout: 30_000, intervals: [1000] })
    .toBe(status);
}

test("admin adds a moderator; the moderator only sees moderation pages", async ({ browser }) => {
  const mod = await createUser("mod-e2e", "Moderator-pass-123");
  users.push(mod);
  const { context, page } = await adminPage(browser, admin);
  await page.goto("/ro/admin/staff");
  await expect(page.getByRole("heading", { level: 1, name: "Staff" })).toBeVisible();
  await expect(page.getByText("Nu îți poți schimba propriul rol.")).toBeVisible();

  const add = page.locator("form", { has: page.getByRole("heading", { name: "Adaugă un membru" }) });
  await add.getByLabel("Email").fill(mod.email);
  await add.getByLabel("Rol").selectOption("moderator");
  await add.getByLabel("Motivul (obligatoriu)").fill("Moderare recenzii E2E");
  await add.getByRole("button", { name: "Adaugă în staff" }).click();
  await expect(page.getByText("Rolul a fost modificat.")).toBeVisible();
  const row = page.getByRole("table").first().getByRole("row", { name: new RegExp(mod.email) });
  await expect(row.getByRole("combobox")).toHaveValue("moderator");
  await expect(page.getByRole("table").last().getByRole("row", { name: new RegExp(mod.email) })).toContainText(
    "Moderare recenzii E2E",
  ); // log
  await context.close();

  // Moderator: TOTP enrollment, then a reduced menu; admin-only pages send back to the dashboard.
  const mctx = await proxiedContext(browser);
  const mp = await mctx.newPage();
  await signInWithPassword(mp, mod.email, "Moderator-pass-123");
  await mp.goto("/ro/admin");
  await expect(mp).toHaveURL(/\/ro\/admin\/mfa$/);
  await mp.getByRole("button", { name: "Generează codul QR" }).click();
  const secret = (await mp.locator("code").first().innerText()).trim();
  await mp.getByLabel("Cod de 6 cifre").fill(await freshTotp(secret));
  await mp.getByRole("button", { name: "Verifică" }).click();
  await expect(mp.getByRole("heading", { level: 1, name: "Panou de administrare" })).toBeVisible();
  const nav = mp.getByRole("navigation", { name: "Meniu administrare" });
  await expect(nav.getByRole("link", { name: "Recenzii" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Contact" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Staff" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Magazine și feeduri" })).toHaveCount(0);
  await mp.goto("/ro/admin/reviews");
  await expect(mp).toHaveURL(/\/ro\/admin\/reviews$/);
  await mp.goto("/ro/admin/contact");
  await expect(mp).toHaveURL(/\/ro\/admin\/contact$/);
  for (const p of ["staff", "maintenance", "merchants", "settings", "users"]) {
    await mp.goto(`/ro/admin/${p}`);
    await expect(mp, p).toHaveURL(/\/ro\/admin$/);
  }
  await mctx.close();

  // Removing the moderator: the role is gone.
  const again = await adminPage(browser, admin);
  await again.page.goto("/ro/admin/staff");
  const r2 = again.page.getByRole("table").first().getByRole("row", { name: new RegExp(mod.email) });
  await r2.getByLabel("Rol").selectOption("none");
  await r2.getByLabel("Motivul (obligatoriu)").fill("Test terminat");
  await r2.getByRole("button", { name: "Aplică" }).click();
  await expect(again.page.getByText("Rolul a fost modificat.")).toBeVisible();
  await expect(again.page.getByRole("table").first().getByRole("row", { name: new RegExp(mod.email) })).toHaveCount(0);
  expect(await rest<unknown[]>(`user_roles?user_id=eq.${mod.id}`)).toHaveLength(0);
  await again.context.close();
});

test("maintenance mode: 503 with the message for visitors, admin keeps working, ends by itself", async ({ browser, request }) => {
  const { context, page } = await adminPage(browser, admin);
  await page.goto("/ro/admin/maintenance");
  await expect(page.getByRole("heading", { level: 1, name: "Mod mentenanță" })).toBeVisible();
  await page.getByLabel("Activează modul de mentenanță").check();
  await page.getByLabel("Mesajul afișat (română, obligatoriu)").fill("Actualizăm baza de date E2E.");
  await page.getByLabel("Se termină la (opțional)").fill(bucharestLocal(new Date(Date.now() + 30 * 60_000)));
  await page.getByRole("button", { name: "Salvează" }).click();
  await expect(page.getByText("Salvat.")).toBeVisible();
  await expect(page.getByText("activ acum")).toBeVisible();

  await waitStatus(request, "/ro", 503);
  const res = await request.get("/ro/cautare?q=tv", { maxRedirects: 0 });
  expect(res.status()).toBe(503);
  expect(await res.text()).toContain("Actualizăm baza de date E2E.");
  expect(Number(res.headers()["retry-after"])).toBeGreaterThan(60);
  expect((await request.get("/en", { maxRedirects: 0 })).status()).toBe(503);
  expect((await request.get("/api/health")).status()).toBe(200);
  expect((await request.get("/ro/autentificare")).status()).toBe(200);
  await page.goto("/ro/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Panou de administrare" })).toBeVisible();

  // Turn off from the admin page.
  await page.goto("/ro/admin/maintenance");
  await page.getByLabel("Activează modul de mentenanță").uncheck();
  await page.getByRole("button", { name: "Salvează" }).click();
  await expect(page.getByText("oprit")).toBeVisible();
  await waitStatus(request, "/ro", 200);
  await context.close();

  // Automatic end: an active window that ends in a few seconds.
  await rest("site_maintenance?id=eq.1", {
    method: "PATCH",
    json: { enabled: true, message_ro: "Pauză scurtă E2E", starts_at: null, ends_at: new Date(Date.now() + 15_000).toISOString() },
  });
  await waitStatus(request, "/ro", 503);
  await waitStatus(request, "/ro", 200);
});
