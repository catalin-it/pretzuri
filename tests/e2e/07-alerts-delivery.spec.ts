import { expect, test } from "./helpers/fixtures";
import { clearMail, createUser, deleteUser, mailCount, rest, rpc, waitMail, type TestUser } from "./helpers/api";
import { signInWithCode } from "./helpers/ui";

// Price alert delivery: evaluate + dispatch (run_price_alerts -> alert_outbox -> pg_net -> alerts-dispatch ->
// Mailpit), correct locale/price/link, no duplicate on a second run, re-notify only on a lower price.

// Prices use the same format as the site (Intl puts a no-break space before "lei" / after "RON").
const sp = (s: string) => s.replace(/ /g, " ");
const RUN = Date.now().toString(36);
const users: TestUser[] = [];
let merchantId = 0;
const productIds: number[] = [];

async function product(key: string, offer: Record<string, unknown>) {
  const [p] = await rest<{ id: number; slug: string }[]>("products", {
    method: "POST",
    json: { slug: `e2e-alert-${key}-${RUN}`, title: `E2E Alert ${key} ${RUN}` },
  });
  productIds.push(p.id);
  const [o] = await rest<{ id: number }[]>("offers", {
    method: "POST",
    json: {
      merchant_id: merchantId,
      product_id: p.id,
      external_id: `${key}-${RUN}`,
      title: `Offer ${key}`,
      url: `https://shop.example/${key}`,
      price: 100,
      shipping_cost: 0,
      availability: "in_stock",
      ...offer,
    },
  });
  return { ...p, offerId: o.id };
}

async function alertFor(u: TestUser, productId: number, target: number, extra: Record<string, unknown> = {}) {
  const [a] = await rest<{ id: number }[]>("price_alerts", {
    method: "POST",
    json: { user_id: u.id, product_id: productId, target_price: target, notify_email: true, ...extra },
  });
  return a.id;
}

async function runAlerts() {
  await rpc("run_price_alerts");
}

test.beforeAll(async () => {
  const [m] = await rest<{ id: number }[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-alerts-${RUN}`, name: `E2E Alerts Shop ${RUN}`, website: "https://shop.example" },
  });
  merchantId = m.id;
});

test.afterAll(async () => {
  for (const u of users) await deleteUser(u.id);
  if (productIds.length) await rest(`products?id=in.(${productIds.join(",")})`, { method: "DELETE" }).catch(() => undefined);
  if (merchantId) await rest(`merchants?id=eq.${merchantId}`, { method: "DELETE" }).catch(() => undefined);
});

test("alert above the current price: one email (ro), none on rerun, again only on a lower price", async () => {
  test.setTimeout(180_000);
  const u = await createUser("alert-ro");
  users.push(u);
  await rest(`profiles?id=eq.${u.id}`, { method: "PATCH", json: { locale: "ro" } });
  const p = await product("ro", {});
  const alertId = await alertFor(u, p.id, 150);
  await clearMail(u.email);

  await runAlerts();
  const mail = await waitMail(u.email, { subject: /Alertă de preț/, timeoutMs: 90_000 });
  expect(sp(mail.Subject)).toBe(`Alertă de preț: ${`E2E Alert ro ${RUN}`} costă acum 100,00 lei`);
  expect(sp(mail.Text)).toContain("100,00 lei");
  expect(sp(mail.Text)).toContain("150,00 lei"); // the target
  expect(mail.Text).toContain(`/ro/p/${p.slug}`);
  expect(mail.Text).toContain("/ro/cont/alerte"); // unsubscribe / manage link
  expect(mail.HTML).toContain(`/ro/p/${p.slug}`);

  const sent = await rest<{ status: string; price: string }[]>(`alert_outbox?select=status,price&alert_id=eq.${alertId}`);
  expect(sent).toHaveLength(1);
  const [alert] = await rest<{ last_notified_price: string }[]>(`price_alerts?select=last_notified_price&id=eq.${alertId}`);
  expect(Number(alert.last_notified_price)).toBe(100);

  // Second run: no duplicate row, no duplicate mail.
  await runAlerts();
  await new Promise((r) => setTimeout(r, 8_000));
  expect(await rest<unknown[]>(`alert_outbox?select=id&alert_id=eq.${alertId}`)).toHaveLength(1);
  expect(await mailCount(u.email)).toBe(1);

  // Price drops below the last notified price: a new notification.
  await rest(`offers?id=eq.${p.offerId}`, { method: "PATCH", json: { price: 90 } });
  await runAlerts();
  await expect.poll(() => mailCount(u.email), { timeout: 90_000 }).toBe(2);
  expect(await rest<unknown[]>(`alert_outbox?select=id&alert_id=eq.${alertId}`)).toHaveLength(2);
});

test("english profile gets the English email; no mail when it must not fire", async () => {
  test.setTimeout(180_000);
  const en = await createUser("alert-en");
  users.push(en);
  await rest(`profiles?id=eq.${en.id}`, { method: "PATCH", json: { locale: "en" } });
  const off = await createUser("alert-off");
  users.push(off);
  await rest(`profiles?id=eq.${off.id}`, { method: "PATCH", json: { email_alerts: false } });

  const pEn = await product("en", { shipping_cost: 10 }); // total 110
  const pCheap = await product("below", {}); // total 100, target 50 -> must not fire
  const pOos = await product("oos", { availability: "out_of_stock" }); // never fires while out of stock
  const pOff = await product("off", {}); // fires but the user switched email alerts off
  await alertFor(en, pEn.id, 110); // boundary: price <= target fires
  await alertFor(en, pCheap.id, 50);
  await alertFor(en, pOos.id, 500);
  await alertFor(off, pOff.id, 500);
  await clearMail(en.email);
  await clearMail(off.email);

  await runAlerts();
  const mail = await waitMail(en.email, { subject: /Price alert/, timeoutMs: 90_000 });
  expect(sp(mail.Subject)).toBe(`Price alert: E2E Alert en ${RUN} is now RON 110.00`);
  expect(mail.Text).toContain(`/en/p/${pEn.slug}`);
  await new Promise((r) => setTimeout(r, 8_000));
  expect(await mailCount(en.email)).toBe(1); // only the fired one
  expect(await mailCount(off.email)).toBe(0);
  const outbox = await rest<{ product_id: number }[]>(`alert_outbox?select=product_id&user_id=eq.${en.id}`);
  expect(outbox.map((o) => o.product_id)).toEqual([pEn.id]);
});

test("one-click unsubscribe: email link -> confirm page -> alert off; RFC 8058 POST", async ({ page, request }) => {
  test.setTimeout(180_000);
  const u = await createUser("alert-unsub");
  users.push(u);
  const p = await product("unsub", {});
  const alertId = await alertFor(u, p.id, 150);
  await clearMail(u.email);
  await runAlerts();
  const mail = await waitMail(u.email, { subject: /Alertă de preț/, timeoutMs: 90_000 });
  const link = /\/ro\/alerte\/dezabonare\?t=([0-9a-f-]{36})/.exec(mail.Text);
  expect(link, "the email carries a turn-off link").not.toBeNull();
  const token = link![1];

  // Opening the link changes nothing.
  await page.goto(`/ro/alerte/dezabonare?t=${token}`);
  await expect(page.getByRole("heading", { level: 1, name: "Oprește alerta de preț" })).toBeVisible();
  await expect(page.getByText(`E2E Alert unsub ${RUN}`)).toBeVisible();
  const [before] = await rest<{ is_active: boolean }[]>(`price_alerts?select=is_active&id=eq.${alertId}`);
  expect(before.is_active).toBe(true);

  await page.getByRole("button", { name: "Oprește alerta" }).click();
  await expect(page.getByRole("status")).toContainText("alerta a fost oprită");
  const [after] = await rest<{ is_active: boolean }[]>(`price_alerts?select=is_active&id=eq.${alertId}`);
  expect(after.is_active).toBe(false);

  await page.goto(`/en/alerte/dezabonare?t=${token}`);
  await expect(page.getByRole("status")).toContainText("already turned off");
  await page.goto("/ro/alerte/dezabonare?t=not-a-token");
  await expect(page.locator("main p[role=alert]")).toContainText("Linkul nu este valid");

  // RFC 8058 endpoint: wrong body -> 400, plain GET -> confirmation page, one-click POST -> 200.
  await rest(`price_alerts?id=eq.${alertId}`, { method: "PATCH", json: { is_active: true } });
  const bad = await request.post(`/api/alerts/unsubscribe?t=${token}`, { form: { foo: "bar" } });
  expect(bad.status()).toBe(400);
  const get = await request.get(`/api/alerts/unsubscribe?t=${token}`, { maxRedirects: 0 });
  expect(get.status()).toBe(303);
  expect(get.headers().location).toContain(`/ro/alerte/dezabonare?t=${token}`);
  const getEn = await request.get(`/api/alerts/unsubscribe?t=${token}&l=en`, { maxRedirects: 0 });
  expect(getEn.headers().location).toContain(`/en/alerte/dezabonare?t=${token}`);
  const ok = await request.post(`/api/alerts/unsubscribe?t=${token}`, { form: { "List-Unsubscribe": "One-Click" } });
  expect(ok.status()).toBe(200);
  const [again] = await rest<{ is_active: boolean }[]>(`price_alerts?select=is_active&id=eq.${alertId}`);
  expect(again.is_active).toBe(false);
});

test("daily digest: emails wait for 08:00, then one email lists every triggered alert", async () => {
  test.setTimeout(180_000);
  const u = await createUser("alert-digest");
  users.push(u);
  await rest(`profiles?id=eq.${u.id}`, { method: "PATCH", json: { locale: "ro", alert_email_digest: true } });
  const p1 = await product("dg1", {});
  const p2 = await product("dg2", { price: 200 });
  const a1 = await alertFor(u, p1.id, 150);
  const a2 = await alertFor(u, p2.id, 250);
  const p3 = await product("dg3", { price: 50 });
  const a3 = await alertFor(u, p3.id, 80);
  await clearMail(u.email);

  await runAlerts();
  await new Promise((r) => setTimeout(r, 8_000));
  expect(await mailCount(u.email)).toBe(0); // waiting for the digest time
  const waiting = await rest<{ status: string; attempts: number; email_done: boolean }[]>(
    `alert_outbox?select=status,attempts,email_done&alert_id=in.(${a1},${a2})`,
  );
  expect(waiting).toHaveLength(2); // a1, a2 (a3 is checked separately below)
  expect(waiting.every((r) => r.status === "pending" && !r.email_done && r.attempts === 0)).toBe(true);

  // The user turns off the third alert before 08:00: it must not be in the digest.
  await rest(`price_alerts?id=eq.${a3}`, { method: "PATCH", json: { is_active: false } });
  // Pretend the alerts fired yesterday: the digest time has passed.
  const yesterday = new Date(Date.now() - 26 * 3_600_000).toISOString();
  await rest(`alert_outbox?alert_id=in.(${a1},${a2},${a3})`, { method: "PATCH", json: { created_at: yesterday } });
  await runAlerts();
  const mail = await waitMail(u.email, { subject: /Alerte de preț: 2 produse/, timeoutMs: 90_000 });
  expect(mail.Text).toContain(`/ro/p/${p1.slug}`);
  expect(mail.Text).toContain(`/ro/p/${p2.slug}`);
  expect(sp(mail.Text)).toContain("200,00 lei");
  expect(mail.Text).toContain("/ro/alerte/dezabonare?t=");
  expect(mail.Text).not.toContain(`/ro/p/${p3.slug}`);
  await expect
    .poll(async () => (await rest<{ status: string }[]>(`alert_outbox?select=status&alert_id=in.(${a1},${a2},${a3})`)).map((r) => r.status).join())
    .toBe("sent,sent,sent"); // a3: closed without an email
  await new Promise((r) => setTimeout(r, 3_000));
  expect(await mailCount(u.email)).toBe(1); // one email, not two
});

test("variants from the product page: 'any drop' (reference + threshold), then 'back in stock' once", async ({ page }) => {
  test.setTimeout(300_000);
  const u = await createUser("alert-var");
  users.push(u);
  await rest(`profiles?id=eq.${u.id}`, { method: "PATCH", json: { locale: "ro" } });
  const p = await product("var", { price: 200 });
  await signInWithCode(page, u.email);

  // Any drop: the database sets the reference (200) and threshold (198), whatever the client sends.
  await page.goto(`/ro/p/${p.slug}`);
  await page.getByRole("button", { name: "Anunță-mă când scade prețul" }).click();
  await page.getByRole("radio", { name: "La orice scădere de preț" }).check();
  await expect(page.getByLabel("Preț țintă (lei)")).toHaveCount(0);
  await page.getByRole("button", { name: "Salvează alerta" }).click();
  await expect(page.getByText(/Alertă activă: orice scădere sub 200,00/)).toBeVisible();
  const [a] = await rest<{ id: number; kind: string; ref_price: string; target_price: string }[]>(
    `price_alerts?select=id,kind,ref_price,target_price&user_id=eq.${u.id}`,
  );
  expect([a.kind, Number(a.ref_price), Number(a.target_price)]).toEqual(["drop", 200, 198]);
  await clearMail(u.email);

  // 0.50 lei lower: under the 1 leu minimum, nothing.
  await rest(`offers?id=eq.${p.offerId}`, { method: "PATCH", json: { price: 199.5 } });
  await runAlerts();
  await new Promise((r) => setTimeout(r, 6_000));
  expect(await mailCount(u.email)).toBe(0);

  // 198: notified with the reference, Omnibus-neutral wording; the reference moves to 198.
  await rest(`offers?id=eq.${p.offerId}`, { method: "PATCH", json: { price: 198 } });
  await runAlerts();
  const mail = await waitMail(u.email, { subject: /Preț mai mic/, timeoutMs: 90_000 });
  expect(sp(mail.Subject)).toBe(`Preț mai mic: E2E Alert var ${RUN} costă acum 198,00 lei`);
  expect(sp(mail.Text)).toContain("Înainte: 200,00 lei");
  expect(mail.Text).not.toMatch(/reducer|%/i);
  const [moved] = await rest<{ ref_price: string; target_price: string }[]>(`price_alerts?select=ref_price,target_price&id=eq.${a.id}`);
  expect([Number(moved.ref_price), Number(moved.target_price)]).toEqual([198, 196.02]);
  await runAlerts();
  await new Promise((r) => setTimeout(r, 6_000));
  expect(await mailCount(u.email)).toBe(1);

  // Out of stock: switch the alert to "back in stock" (only offered without an available offer).
  await rest(`offers?id=eq.${p.offerId}`, { method: "PATCH", json: { availability: "out_of_stock" } });
  await page.goto(`/ro/p/${p.slug}`);
  await page.getByRole("button", { name: "Modifică alerta de preț" }).click();
  await page.getByRole("radio", { name: "Când revine în stoc" }).check();
  await page.getByRole("button", { name: "Salvează alerta" }).click();
  await expect(page.getByText("Alertă activă: când revine în stoc")).toBeVisible();
  await clearMail(u.email);
  await runAlerts();
  await new Promise((r) => setTimeout(r, 6_000));
  expect(await mailCount(u.email)).toBe(0);

  await rest(`offers?id=eq.${p.offerId}`, { method: "PATCH", json: { availability: "in_stock" } });
  await runAlerts();
  const back = await waitMail(u.email, { subject: /Din nou în stoc/, timeoutMs: 90_000 });
  expect(sp(back.Subject)).toBe(`Din nou în stoc: E2E Alert var ${RUN}, de la 198,00 lei`);
  expect(back.Text).toContain("Alerta s-a oprit automat.");
  const [off] = await rest<{ is_active: boolean }[]>(`price_alerts?select=is_active&id=eq.${a.id}`);
  expect(off.is_active).toBe(false);
  await runAlerts();
  await new Promise((r) => setTimeout(r, 6_000));
  expect(await mailCount(u.email)).toBe(1);

  // While in stock, "back in stock" is refused by the database even if a client asks for it.
  await page.goto(`/ro/p/${p.slug}`);
  await page.getByRole("button", { name: "Modifică alerta de preț" }).click();
  await page.getByRole("radio", { name: "Când revine în stoc" }).check();
  await page.getByRole("button", { name: "Salvează alerta" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Produsul" })).toHaveText(
    "Produsul este acum disponibil: alege o alertă de preț.",
  );
});

test("account alerts page: filter by state and sort by closeness to the target or by product", async ({ page }) => {
  const u = await createUser("alert-list");
  users.push(u);
  const near = await product("list-near", { price: 105 });
  const far = await product("list-far", { price: 300 });
  const paused = await product("list-paused", { price: 100 });
  // The listing reads products.min_price (kept by the worker's refresh); set it directly for the fixtures.
  for (const [p, v] of [[near, 105], [far, 300], [paused, 100]] as const) {
    await rest(`products?id=eq.${p.id}`, { method: "PATCH", json: { min_price: v } });
  }
  await alertFor(u, far.id, 100); // oldest
  await alertFor(u, near.id, 100);
  await alertFor(u, paused.id, 90, { is_active: false, last_notified_at: new Date().toISOString() }); // newest
  await signInWithCode(page, u.email);

  const titles = () => page.getByTestId("alert-list").locator("li > a").allTextContents();
  await page.goto("/ro/cont/alerte");
  const filters = page.getByTestId("alert-filters");
  await expect(filters.getByRole("link", { name: "Toate (3)" })).toHaveAttribute("aria-current", "page");
  expect(await titles()).toEqual(["list-paused", "list-near", "list-far"].map((k) => `E2E Alert ${k} ${RUN}`));

  await filters.getByRole("link", { name: "În pauză (1)" }).click();
  await expect(page).toHaveURL(/stare=pauza/);
  await expect(page.getByTestId("alert-list").locator("li")).toHaveCount(1);
  await expect(page.getByText(`E2E Alert list-paused ${RUN}`)).toBeVisible();

  await filters.getByRole("link", { name: "Active (2)" }).click();
  await expect(page).toHaveURL(/stare=active$/);
  await page.getByTestId("alert-sorts").getByRole("link", { name: "Cele mai aproape de preț țintă" }).click();
  await expect(page).toHaveURL(/stare=active&ordine=aproape/);
  await expect(page.getByTestId("alert-list").locator("li > a")).toHaveText([`E2E Alert list-near ${RUN}`, `E2E Alert list-far ${RUN}`]);

  await page.goto("/ro/cont/alerte?stare=notificate&ordine=nonsense");
  await expect(page.getByTestId("alert-list").locator("li")).toHaveCount(1);
  await expect(page.getByTestId("alert-sorts").getByRole("link", { name: "Cele mai noi" })).toHaveAttribute("aria-current", "page");
});

test("account alerts page: 30-day lowest-price sparkline per alert, from the price history", async ({ page }) => {
  const u = await createUser("alert-spark");
  users.push(u);
  const p = await product("spark", { price: 120 });
  const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  for (const [price, h] of [[150, 72], [120, 1]] as const) {
    await rest("price_history", { method: "POST", json: { offer_id: p.offerId, product_id: p.id, price, availability: "in_stock", recorded_at: ago(h) } });
  }
  await alertFor(u, p.id, 100);
  await signInWithCode(page, u.email);
  await page.goto("/ro/cont/alerte");
  const spark = page.getByTestId("alert-spark");
  await expect(spark.getByRole("img")).toHaveAttribute("aria-label", /^Cel mai mic preț pe zi în ultimele 30 de zile, între 120,00\slei și 150,00\slei$/);
  await expect(spark).toContainText(/30 de zile: 120,00\slei – 150,00\slei/);
});
