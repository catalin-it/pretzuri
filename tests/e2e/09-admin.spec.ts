import type { BrowserContext, Page } from "@playwright/test";
import { a11yBasics, expect, noRawKeys, test } from "./helpers/fixtures";
import { createUser, deleteUser, rest, type TestUser } from "./helpers/api";
import { ADMIN_PASSWORD, adminPage, createAdminSession, freshTotp, proxiedContext, type AdminSession } from "./helpers/admin";
import { signInWithCode, signInWithPassword } from "./helpers/ui";

// Admin (TOTP / aal2): access control, dashboard numbers, merchants + feeds (validation, run now -> worker -> run
// report), category mapping, users/roles, settings. A throw-away admin enrolls a fresh TOTP factor.
// Everything created here (merchants, feeds, mappings, products from the import) is removed in afterAll.

test.describe.configure({ mode: "serial" });

const RUN = Date.now().toString(36);
let admin: AdminSession;
let ctx: BrowserContext;
let page: Page;
const extraUsers: TestUser[] = [];
const merchantIds: number[] = [];

test.beforeAll(async ({ browser }) => {
  admin = await createAdminSession(browser);
  ({ context: ctx, page } = await adminPage(browser, admin));
});

test.afterAll(async () => {
  for (const id of merchantIds) {
    // Products only this merchant's offers created would stay orphaned: remove them first.
    const offers = await rest<{ product_id: number }[]>(`offers?select=product_id&merchant_id=eq.${id}`).catch(() => []);
    await rest(`merchants?id=eq.${id}`, { method: "DELETE" }).catch(() => undefined);
    for (const { product_id } of offers) {
      const left = await rest<{ id: number }[]>(`offers?select=id&product_id=eq.${product_id}&limit=1`).catch(() => [{ id: 0 }]);
      if (left.length === 0) await rest(`products?id=eq.${product_id}`, { method: "DELETE" }).catch(() => undefined);
    }
  }
  await ctx?.close();
  await deleteUser(admin?.user.id);
  for (const u of extraUsers) await deleteUser(u.id);
});

/** Submit a form skipping the browser validation, to reach the server-side checks. */
async function submitNoValidate(p: Page, form: ReturnType<Page["locator"]>) {
  await form.evaluate((f: HTMLFormElement) => {
    f.noValidate = true;
  });
  await form.getByRole("button", { name: /^(Salvează|Adaugă magazin|Adaugă feed)$/ }).click();
}

test("access: anonymous and normal users get 404, an admin without TOTP is stepped up", async ({ browser, request }) => {
  for (const path of ["/ro/admin", "/ro/admin/merchants", "/ro/admin/matching", "/en/admin/settings"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  const normal = await createUser("normal-e2e");
  extraUsers.push(normal);
  const nctx = await proxiedContext(browser);
  const np = await nctx.newPage();
  await signInWithCode(np, normal.email);
  for (const path of ["/ro/admin", "/ro/admin/users", "/ro/admin/mfa"]) {
    const r = await np.goto(path);
    expect(r?.status(), path).toBe(404);
  }
  await nctx.close();

  // Same admin, new session: password-less sign-in gives aal1 -> TOTP challenge.
  const actx = await proxiedContext(browser);
  const ap = await actx.newPage();
  await signInWithPassword(ap, admin.user.email, ADMIN_PASSWORD);
  await ap.goto("/ro/admin/feeds/1");
  await expect(ap).toHaveURL(/\/ro\/admin\/mfa$/);
  await a11yBasics(ap);
  await expect(ap.getByRole("heading", { level: 1 })).toHaveText("Cod de autentificare");
  await ap.getByLabel("Cod de 6 cifre").fill("12");
  await ap.getByRole("button", { name: "Verifică" }).click();
  expect(await ap.getByLabel("Cod de 6 cifre").evaluate((el: HTMLInputElement) => el.validity.patternMismatch)).toBe(true); // blocked by the browser
  await ap.getByLabel("Cod de 6 cifre").fill("000000");
  await ap.getByRole("button", { name: "Verifică" }).click();
  await expect(ap.getByText("Cod greșit sau expirat. Încearcă din nou.")).toBeVisible();
  expect((await ap.goto("/ro/admin"))?.url()).toMatch(/\/admin\/mfa$/); // still gated
  await ap.getByLabel("Cod de 6 cifre").fill(await freshTotp(admin.secret));
  await ap.getByRole("button", { name: "Verifică" }).click();
  await expect(ap.getByRole("heading", { level: 1, name: "Panou de administrare" })).toBeVisible();
  await actx.close();
});

test("every admin page (ro, en): one h1, labelled fields, no raw keys, no errors", async () => {
  const paths = ["", "/merchants", "/categories", "/categories?show=all", "/matching", "/reviews", "/users", "/settings", "/staff", "/maintenance", "/contact", "/synonyms", "/clicks", "/clicks?zile=7", "/quality", "/quality?problema=no_code", "/users?q=a%00b", "/categories?q=a%00b"];
  for (const loc of ["ro", "en"]) {
    for (const p of paths) {
      const res = await page.goto(`/${loc}/admin${p}`);
      expect(res?.status(), `${loc}${p}`).toBe(200);
      expect(res?.headers()["cache-control"]).toContain("no-store");
      await a11yBasics(page);
      await noRawKeys(page);
    }
  }
  await page.goto("/ro/admin/merchants/999999");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible(); // 404 page
  expect((await page.goto("/ro/admin/merchants/abc"))?.status()).toBe(404);
  expect((await page.goto("/ro/admin/feeds/999999"))?.status()).toBe(404);
  expect((await page.goto("/ro/admin/runs/999999"))?.status()).toBe(404);
  expect((await page.goto("/ro/admin/products/999999"))?.status()).toBe(404);
});

test("admin at 375 px: no page-wide horizontal scrolling (wide tables scroll inside their box)", async () => {
  const [m] = await rest<{ id: number }[]>("merchants?select=id&order=id&limit=1");
  const [f] = await rest<{ id: number }[]>("feed_sources?select=id&order=id&limit=1");
  const [pr] = await rest<{ id: number }[]>("products?select=id&status=eq.active&order=id&limit=1");
  const paths = ["", "/merchants", "/categories", "/matching", "/reviews", "/users", "/settings", "/staff", "/maintenance", "/contact"];
  if (m) paths.push(`/merchants/${m.id}`);
  if (f) paths.push(`/feeds/${f.id}`);
  if (pr) paths.push(`/products/${pr.id}`);
  await page.setViewportSize({ width: 375, height: 800 });
  try {
    const wide: string[] = [];
    for (const loc of ["ro", "en"]) {
      for (const p of paths) {
        await page.goto(`/${loc}/admin${p}`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (overflow > 1) wide.push(`${loc}${p} (+${overflow}px)`);
      }
    }
    expect(wide).toEqual([]);
  } finally {
    await page.setViewportSize({ width: 1280, height: 800 });
  }
});

test("dashboard numbers match the database", async () => {
  await page.goto("/ro/admin");
  const count = async (q: string) => (await rest<unknown[]>(q)).length;
  const expected: Record<string, number> = {
    "Produse active": await count("products?select=id&status=eq.active"),
    "Oferte active": await count("offers?select=id&is_active=eq.true"),
    "Surse de feed": await count("feed_sources?select=id"),
    "Potriviri de verificat": await count("match_queue?select=id&status=eq.open"),
    "Categorii nemapate": await count("category_mappings?select=id&category_id=is.null"),
    "Recenzii în așteptare": await count("reviews?select=id&status=eq.pending"),
    "Sesizări deschise": await count("review_reports?select=id&status=eq.open"),
  };
  for (const [label, n] of Object.entries(expected)) {
    const card = page.locator("div, a").filter({ has: page.getByText(label, { exact: true }) }).last();
    const value = (await card.locator("span").first().innerText()).replace(/\D/g, "");
    expect(Number(value), label).toBe(n);
  }
  await expect(page.getByRole("heading", { name: "Ultimele importuri" })).toBeVisible();
});

test("scheduled jobs: every pretzuri pg_cron job with its newest run; the RPC is admin only", async () => {
  await page.goto("/ro/admin");
  const jobs = page.getByTestId("cron-jobs");
  await expect(jobs.getByRole("heading", { name: "Sarcini programate" })).toBeVisible();
  const refresh = jobs.getByRole("row").filter({ hasText: "refresh_price_drops" });
  await expect(refresh).toContainText("3,18,33,48 * * * *");
  // Right after dev-up a job can still read "late" until its next run; it must never be "failed".
  await expect(refresh.getByText(/În regulă|Rulează|Întârziată|Erori recente/)).toBeVisible();
  await expect(page.getByTestId("cron-jobs-error")).toHaveCount(0);
  await expect(jobs.getByRole("row").filter({ hasText: "purge_cron_history" })).toHaveCount(1);
  // service_role has no admin identity: admin_guard refuses it like any non-admin.
  await expect(rest("rpc/admin_cron_status", { method: "POST", json: {} })).rejects.toThrow(/admin only|42501/);
});

test("feed health: problems first, drop / failed / late signals, trend on the feed page", async () => {
  const [m] = await rest<{ id: number }[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-health-${RUN}`, name: `E2E Health ${RUN}`, website: "https://shop.example" },
  });
  merchantIds.push(m.id);
  const hour = 3_600_000;
  const at = (h: number) => new Date(Date.now() - h * hour).toISOString();
  // Active feeds whose next run is far away (the worker leaves them alone) or overdue (late).
  const feed = async (name: string, nextRunAt: string) =>
    (
      await rest<{ id: number }[]>("feed_sources", {
        method: "POST",
        json: { merchant_id: m.id, name, type: "direct_xml", url: "https://shop.example/feed.xml", next_run_at: nextRunAt },
      })
    )[0].id;
  const future = new Date(Date.now() + 30 * 24 * hour).toISOString();
  const shrinking = await feed(`Shrinking ${RUN}`, future);
  const broken = await feed(`Broken ${RUN}`, at(3));
  const runs = (feed_source_id: number, list: [string, number, number][]) =>
    rest("feed_runs", {
      method: "POST",
      json: list.map(([status, rows, h]) => ({ feed_source_id, status, rows_read: rows, rows_valid: rows, started_at: at(h), finished_at: at(h) })),
    });
  await runs(shrinking, [["ok", 1000, 30], ["ok", 1040, 20], ["not_modified", 0, 15], ["ok", 400, 10]]);
  await runs(broken, [["ok", 500, 30], ["failed", 0, 5]]);

  await page.goto("/ro/admin");
  await expect(page.getByRole("heading", { name: "Starea feed-urilor" })).toBeVisible();
  const rows = page.getByTestId("feed-health");
  const rowOf = (name: string) => rows.filter({ hasText: name });
  await expect(rowOf(`Shrinking ${RUN}`)).toContainText("mult mai puține rânduri");
  await expect(rowOf(`Shrinking ${RUN}`)).toContainText(/100\s%/); // not_modified is not a failure
  await expect(rowOf(`Broken ${RUN}`)).toContainText(/50\s%/);
  await expect(rowOf(`Broken ${RUN}`)).toContainText("ultima rulare a eșuat");
  await expect(rowOf(`Broken ${RUN}`)).toContainText("întârziat");
  // Problems (bad) come before warnings.
  const names = await rows.locator("td:first-child").allInnerTexts();
  expect(names.findIndex((t) => t.includes(`Broken ${RUN}`))).toBeLessThan(names.findIndex((t) => t.includes(`Shrinking ${RUN}`)));
  await expect(rowOf(`Shrinking ${RUN}`).getByRole("img")).toHaveAttribute("aria-label", /3 rulări: 1\.000, 1\.040, 400/);

  await page.goto(`/en/admin/feeds/${shrinking}`);
  await expect(page.getByTestId("feed-health")).toContainText("far fewer rows");
  await expect(page.getByTestId("feed-health").getByRole("img")).toHaveAttribute("aria-label", /Rows read in the last 3 runs: 1,000, 1,040, 400/);
});

test("merchant: create, server-side validation, edit, deactivate", async () => {
  await page.goto("/ro/admin/merchants");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Adaugă magazin" }) });
  const open = page.getByText("Adaugă magazin").first();
  if (await open.evaluate((el) => el.tagName === "SUMMARY")) await open.click();

  // Server-side checks (browser validation bypassed).
  const fill = async (o: { name: string; slug: string; website: string; network?: string; affiliate?: boolean }) => {
    await form.getByLabel("Nume", { exact: true }).fill(o.name);
    await form.getByLabel("Slug (URL)").fill(o.slug);
    await form.getByLabel("Site").fill(o.website);
    await form.getByLabel("Rețea de afiliere").selectOption(o.network ?? "");
    const aff = form.getByLabel("Relație de afiliere");
    if (o.affiliate) await aff.check();
    else await aff.uncheck();
  };
  for (const bad of [
    { name: "x", slug: "ok-slug", website: "https://a.example" }, // name too short
    { name: "E2E Bad", slug: "Bad Slug!", website: "https://a.example" },
    { name: "E2E Bad", slug: "ok-slug", website: "ftp://a.example" },
    { name: "E2E Bad", slug: "ok-slug", website: "nu-este-url" },
    { name: "E2E Bad", slug: "ok-slug", website: "https://a.example", affiliate: true }, // affiliate needs a network
  ]) {
    await page.goto("/ro/admin/merchants");
    if (await open.evaluate((el) => el.tagName === "SUMMARY")) await open.click();
    await fill(bad);
    await submitNoValidate(page, form);
    await expect(page.locator("p[role=alert]")).toContainText("Date invalide", { timeout: 15_000 });
  }
  expect(await rest<unknown[]>(`merchants?select=id&slug=in.(ok-slug,bad-slug)`)).toHaveLength(0);

  const slug = `e2e-adm-${RUN}`;
  await page.goto("/ro/admin/merchants");
  if (await open.evaluate((el) => el.tagName === "SUMMARY")) await open.click();
  await fill({ name: `E2E Admin Shop ${RUN}`, slug, website: "https://shop.example", network: "profitshare", affiliate: true });
  await form.getByRole("button", { name: "Adaugă magazin" }).click();
  await expect(page.getByRole("status")).toContainText("Creat.");
  const [m] = await rest<{ id: number; has_affiliate: boolean; affiliate_network: string }[]>(
    `merchants?select=id,has_affiliate,affiliate_network&slug=eq.${slug}`,
  );
  merchantIds.push(m.id);
  expect(m).toMatchObject({ has_affiliate: true, affiliate_network: "profitshare" });

  // Duplicate slug.
  await page.goto("/ro/admin/merchants");
  if (await open.evaluate((el) => el.tagName === "SUMMARY")) await open.click();
  await fill({ name: "Duplicat", slug, website: "https://shop.example" });
  await form.getByRole("button", { name: "Adaugă magazin" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("Există deja");

  // Edit + deactivate / activate.
  await page.goto(`/ro/admin/merchants/${m.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`E2E Admin Shop ${RUN}`);
  const edit = page.locator("section[aria-labelledby=edit-h] form");
  await edit.getByLabel("Informații livrare").fill("Livrare 2-3 zile");
  await edit.getByRole("button", { name: "Salvează" }).click();
  await expect(page.getByRole("status")).toContainText("Salvat.");
  expect((await rest<{ shipping_info: string }[]>(`merchants?select=shipping_info&id=eq.${m.id}`))[0].shipping_info).toBe("Livrare 2-3 zile");
  await page.getByRole("button", { name: "Dezactivează", exact: true }).click();
  await expect(page.getByRole("button", { name: "Activează", exact: true })).toBeVisible();
  expect((await rest<{ is_active: boolean }[]>(`merchants?select=is_active&id=eq.${m.id}`))[0].is_active).toBe(false);
  expect((await page.request.get(`/ro/magazin/${slug}`)).status()).toBe(404); // inactive shops are not public
  await page.getByRole("button", { name: "Activează", exact: true }).click();
  await expect(page.getByRole("button", { name: "Dezactivează", exact: true })).toBeVisible();
});

test("feed: validation, create, run now -> worker -> run report and row errors", async () => {
  test.setTimeout(240_000);
  const [m] = await rest<{ id: number }[]>(`merchants?select=id&slug=eq.e2e-adm-${RUN}`);
  await page.goto(`/ro/admin/merchants/${m.id}`);
  const createForm = () => page.locator("details", { hasText: "Adaugă feed" }).locator("form");
  const openCreate = async () => {
    await page.goto(`/ro/admin/merchants/${m.id}`);
    await page.locator("summary", { hasText: "Adaugă feed" }).click();
  };
  const fill = async (o: { name: string; url: string; options?: string; schedule?: string; type?: string }) => {
    const f = createForm();
    await f.getByLabel("Nume", { exact: true }).fill(o.name);
    await f.getByLabel("Tip").selectOption(o.type ?? "direct_csv");
    await f.getByLabel("URL feed").fill(o.url);
    await f.getByLabel("Opțiuni (JSON)").fill(o.options ?? "");
    await f.getByLabel("Interval (minute)").fill(o.schedule ?? "360");
  };
  const good = "https://fixtures.invalid/direct-bad.csv";
  for (const bad of [
    { name: "F", url: "nu-este-url" },
    { name: "F", url: "ftp://x.example/feed.csv" },
    { name: "F", url: good, options: "{nu e json" },
    { name: "F", url: good, options: "[1,2]" },
    { name: "F", url: good, options: '"text"' },
    { name: "F", url: good, schedule: "14" },
    { name: "F", url: good, schedule: "10081" },
    { name: "", url: good },
  ]) {
    await openCreate();
    await fill(bad);
    await submitNoValidate(page, createForm());
    await expect(page.locator("p[role=alert]"), JSON.stringify(bad)).toContainText("Date invalide", { timeout: 15_000 });
  }
  expect(await rest<unknown[]>(`feed_sources?select=id&merchant_id=eq.${m.id}`)).toHaveLength(0);

  // Boundaries that are valid: 15 and 10080 minutes.
  for (const schedule of ["15", "10080"]) {
    await openCreate();
    await fill({ name: `Limit ${schedule}`, url: good, options: '{"delimiter":";"}', schedule });
    await createForm().getByRole("button", { name: "Adaugă feed" }).click();
    await expect(page.getByRole("status")).toContainText("Creat.");
  }
  const feeds = await rest<{ id: number; name: string; schedule_minutes: number }[]>(`feed_sources?select=id,name,schedule_minutes&merchant_id=eq.${m.id}&order=id`);
  expect(feeds.map((f) => f.schedule_minutes)).toEqual([15, 10080]);

  // Edit one, then run it now.
  const feed = feeds[0];
  await page.goto(`/ro/admin/merchants/${m.id}`);
  const card = page.locator("article").filter({ hasText: "Limit 15" });
  await card.locator("summary", { hasText: "Editează" }).click();
  await card.getByLabel("Nume", { exact: true }).fill("Feed E2E csv");
  await card.getByRole("button", { name: "Salvează" }).click();
  await expect(page.getByRole("status")).toContainText("Salvat.");
  await expect(page.locator("article").filter({ hasText: "Feed E2E csv" })).toBeVisible();

  await page.locator("article").filter({ hasText: "Feed E2E csv" }).getByRole("button", { name: "Rulează acum" }).click();
  await expect(page.getByRole("status")).toContainText(/pus în coadă/);
  // A second request while one is pending is refused (button disabled / "În coadă").
  await expect(page.locator("article").filter({ hasText: "Feed E2E csv" }).getByRole("button", { name: "În coadă" })).toBeDisabled();

  await expect
    .poll(async () => (await rest<{ status: string }[]>(`feed_runs?select=status&feed_source_id=eq.${feed.id}`))[0]?.status, {
      timeout: 150_000,
      intervals: [3000],
    })
    .toMatch(/^(ok|partial)$/);
  const [run] = await rest<{ id: number; status: string; rows_read: number; rows_invalid: number }[]>(
    `feed_runs?select=id,status,rows_read,rows_invalid&feed_source_id=eq.${feed.id}`,
  );
  expect(run.rows_read).toBe(5);
  expect(run.rows_invalid).toBe(3);

  // Run report + row errors.
  await page.goto(`/ro/admin/feeds/${feed.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Feed E2E csv");
  await page.getByRole("link", { name: /\d{2}\.\d{2}\.\d{4}/ }).first().click();
  await expect(page).toHaveURL(new RegExp(`/ro/admin/runs/${run.id}$`));
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`#${run.id}`);
  await expect(page.getByText("Erori (3)")).toBeVisible();
  await a11yBasics(page);
  await noRawKeys(page);
  const errors = await rest<{ field: string }[]>(`feed_run_errors?select=field&run_id=eq.${run.id}`);
  expect(errors).toHaveLength(3);
  // The merchant page shows the last run and the queue button is enabled again.
  await page.goto(`/ro/admin/merchants/${m.id}`);
  await expect(page.locator("article").filter({ hasText: "Feed E2E csv" }).getByRole("button", { name: "Rulează acum" })).toBeEnabled();
});

test("category mapping: single, bulk, unmap leaves products alone", async () => {
  const [m] = await rest<{ id: number }[]>(`merchants?select=id&slug=eq.e2e-adm-${RUN}`);
  const [cat] = await rest<{ id: number; path: string }[]>("categories?select=id,path&path=eq.telefoane-tablete/telefoane-mobile");
  const [cat2] = await rest<{ id: number; path: string }[]>("categories?select=id,path&path=eq.tv-audio-foto/televizoare");
  const mk = async (key: string) => {
    const [p] = await rest<{ id: number }[]>("products", {
      method: "POST",
      json: { slug: `e2e-map-${key.toLowerCase()}-${RUN}`, title: `E2E Map ${key} ${RUN}` },
    });
    await rest("offers", {
      method: "POST",
      json: { merchant_id: m.id, product_id: p.id, external_id: `map-${key}-${RUN}`, title: `o ${key}`, url: "https://shop.example/x", price: 10, category_raw: `E2E > ${key} ${RUN}` },
    });
    await rest("category_mappings", { method: "POST", json: { merchant_id: m.id, source_path: `E2E > ${key} ${RUN}`, offer_count: 1 } });
    return p.id;
  };
  const pa = await mk("A");
  const pb = await mk("B");
  const pc = await mk("C");
  const catOf = async (id: number) => (await rest<{ category_id: number | null }[]>(`products?select=category_id&id=eq.${id}`))[0].category_id;

  await page.goto(`/ro/admin/categories?merchant=${m.id}`);
  await expect(page.getByRole("checkbox", { name: `E2E > A ${RUN}` })).toBeVisible();
  const submit = (op: "Atribuie" | "Elimină maparea") => page.getByRole("button", { name: op });

  // Nothing selected / no category chosen: nothing changes.
  await submit("Atribuie").click();
  await expect(page.locator("p[role=alert]").or(page.getByRole("status"))).toBeVisible();
  expect(await catOf(pa)).toBeNull();

  // Single mapping.
  await page.getByRole("checkbox", { name: `E2E > A ${RUN}` }).check();
  await page.getByLabel("Categorie pentru rândurile selectate").fill(cat.path);
  await submit("Atribuie").click();
  await expect(page.getByRole("status")).toContainText("Maparea categoriilor a fost salvată.");
  expect(await catOf(pa)).toBe(cat.id);
  expect(await catOf(pb)).toBeNull();

  // Bulk: select all remaining, unknown category refused, then valid.
  await page.goto(`/ro/admin/categories?merchant=${m.id}`);
  await page.getByLabel("Selectează tot").check();
  await page.getByLabel("Categorie pentru rândurile selectate").fill("nu/exista");
  await submit("Atribuie").click();
  await expect(page.locator("p[role=alert]")).toBeVisible();
  expect(await catOf(pb)).toBeNull();
  await page.getByLabel("Selectează tot").check();
  await page.getByLabel("Categorie pentru rândurile selectate").fill(cat2.path);
  await submit("Atribuie").click();
  await expect(page.getByRole("status")).toContainText("salvată");
  expect(await catOf(pb)).toBe(cat2.id);
  expect(await catOf(pc)).toBe(cat2.id);
  expect(await catOf(pa)).toBe(cat.id); // never overwritten

  // Unmap: mapping becomes unmapped again, products keep their category.
  await page.goto(`/ro/admin/categories?merchant=${m.id}&show=all`);
  await page.getByRole("checkbox", { name: `E2E > B ${RUN}` }).check();
  await submit("Elimină maparea").click();
  await expect(page.getByRole("status")).toContainText("salvată");
  expect(await catOf(pb)).toBe(cat2.id);
  const maps = await rest<{ category_id: number | null; source_path: string }[]>(
    `category_mappings?select=category_id,source_path&merchant_id=eq.${m.id}&source_path=eq.${encodeURIComponent(`E2E > B ${RUN}`)}`,
  );
  expect(maps[0].category_id).toBeNull();
  await rest(`products?id=in.(${pa},${pb},${pc})`, { method: "DELETE" });
});

test("search synonyms: add, invalid input, effect on search, edit, delete", async () => {
  const word = `zq${RUN}`; // a word no product contains
  const searchCount = async (q: string) =>
    (await rest<unknown[]>("rpc/search_products", { method: "POST", json: { p_query: q, p_limit: 50 } })).length;
  expect(await searchCount(word)).toBe(0);

  await page.goto("/ro/admin/synonyms");
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Adaugă grupul" }) });
  await add.getByLabel("Termeni").fill("doar-un-termen");
  await add.getByRole("button", { name: "Adaugă grupul" }).click();
  await expect(page.getByRole("alert")).toBeVisible();

  await add.getByLabel("Termeni").fill(`${word}, Iphone*`);
  await add.getByRole("button", { name: "Adaugă grupul" }).click();
  await expect(page.getByRole("status")).toHaveText("Creat.");
  const group = page.getByTestId("synonym-group").filter({ has: page.locator(`input[value="${word}, iphone*"]`) });
  await expect(group).toHaveCount(1);
  const iphones = await searchCount("iphone");
  expect(iphones).toBeGreaterThan(0);
  expect(await searchCount(word)).toBe(iphones);
  // The public results page agrees.
  await page.goto(`/ro/cautare?q=${word}`);
  await expect(page.locator("main ul.grid > li").first()).toContainText(/iphone/i);

  // Edit: point the word at another term; then delete.
  await page.goto("/ro/admin/synonyms");
  await group.locator('input[name="terms"]').fill(`${word}, samsung`);
  await group.getByRole("button", { name: "Salvează" }).click();
  await expect(page.getByRole("status")).toHaveText("Salvat.");
  expect(await searchCount(word)).toBe(await searchCount("samsung"));
  const edited = page.getByTestId("synonym-group").filter({ has: page.locator(`input[value="${word}, samsung"]`) });
  await edited.getByRole("button", { name: /Șterge grupul/ }).click();
  await expect(page.getByRole("status")).toHaveText("Șters.");
  expect(await searchCount(word)).toBe(0);
  const log = await rest<{ action: string }[]>("moderation_log?select=action&target_type=eq.search_synonyms&order=id.desc&limit=3");
  expect(log.map((l) => l.action)).toEqual(["synonyms_delete", "synonyms_save", "synonyms_save"]);
});

test("phrase synonyms: a phrase in the query expands to the group; results only grow", async () => {
  const letters = RUN.replace(/\d/g, (d) => "abcdefghij"[Number(d)]);
  const [w1, w2] = [`zqa${letters}`, `zqb${letters}`]; // words no product contains
  const search = async (q: string) =>
    (await rest<{ id: number }[]>("rpc/search_products", { method: "POST", json: { p_query: q, p_limit: 200 } })).map((r) => r.id);
  expect(await search(`${w1} ${w2}`)).toEqual([]);
  const iphones = await search("iphone");
  expect(iphones.length).toBeGreaterThan(0);

  await page.goto("/ro/admin/synonyms");
  const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Adaugă grupul" }) });
  await add.getByLabel("Termeni").fill(`${w1.toUpperCase()}  ${w2}, iphone*`);
  await add.getByRole("button", { name: "Adaugă grupul" }).click();
  await expect(page.getByRole("status")).toHaveText("Creat.");
  const group = page.getByTestId("synonym-group").filter({ has: page.locator(`input[value="${w1} ${w2}, iphone*"]`) });
  await expect(group).toHaveCount(1);

  // The phrase (consecutive words) finds what "iphone" finds; one of its words alone, or the words apart, do not.
  expect((await search(`${w1} ${w2}`)).sort()).toEqual([...iphones].sort());
  expect(await search(w1)).toEqual([]);
  expect(await search(`${w2} ${w1}`)).toEqual([]);
  // A single word of the group expands to the phrase, and the original query keeps its own results.
  expect((await search("iphone")).sort()).toEqual([...iphones].sort());

  await group.getByRole("button", { name: /Șterge grupul/ }).click();
  await expect(page.getByRole("status")).toHaveText("Șters.");
  expect(await search(`${w1} ${w2}`)).toEqual([]);
});

test("zero-result searches: counted per day without personal data, listed for admins", async ({ browser }) => {
  // Letters only, so the "6+ digits" rule cannot drop it.
  const word = `zqmiss${RUN.replace(/\d/g, (d) => "abcdefghij"[Number(d)])}`;
  const anonCtx = await browser.newContext();
  const pub = await anonCtx.newPage();
  for (const q of [word, ` ${word.toUpperCase()} `, `${word}@mail.ro`, `0722 ${word} 123456`]) {
    await pub.goto(`/ro/cautare?q=${encodeURIComponent(q)}`);
    await expect(pub.locator("h1")).toBeVisible();
  }
  // A text that finds products is never counted.
  await pub.goto("/ro/cautare?q=iphone");
  await anonCtx.close();

  type Miss = { query: string; hits: number };
  await expect
    .poll(async () => rest<Miss[]>(`search_misses?select=query,hits&query=eq.${word}`), { timeout: 15_000 })
    .toEqual([{ query: word, hits: 2 }]);
  const leaked = await rest<Miss[]>(`search_misses?select=query,hits&or=(query.like.*@*,query.like.*123456*,query.eq.iphone)`);
  expect(leaked.filter((m) => m.query.includes(word) || m.query === "iphone")).toEqual([]);

  // A text searched only once is not listed (more likely personal: a name, an address).
  const once = `${word}once`;
  await rest("search_misses", { method: "POST", json: { query: once, hits: 1 } });

  await page.goto("/ro/admin/synonyms");
  const table = page.getByTestId("search-misses");
  await expect(table.getByRole("row").filter({ hasText: word })).toContainText("2");
  await expect(table.getByRole("row").filter({ hasText: once })).toHaveCount(0);
  await rest(`search_misses?query=in.(${word},${once})`, { method: "DELETE" });
});

test("settings: validation and persistence", async () => {
  await page.goto("/ro/admin/settings");
  const [before] = await rest<{ value: unknown }[]>("settings?select=value&key=eq.mpn_min_length");
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Salvează" }) });
  const save = () => form.getByRole("button", { name: "Salvează" }).click();
  const field = (k: string) => form.locator(`[name=${k}]`);

  await form.evaluate((f: HTMLFormElement) => {
    f.noValidate = true;
  });
  for (const [k, v] of [
    ["mpn_min_length", "0"],
    ["mpn_min_length", "21"],
    ["mpn_min_length", "2.5"],
    ["match_auto", "1.2"],
    ["feed_min_ratio", "-1"],
    ["allowed_currencies", "lei"],
  ]) {
    const original = await field(k).inputValue();
    await field(k).fill(v);
    await save();
    await expect(page.locator("p[role=alert]"), `${k}=${v}`).toContainText("Date invalide", { timeout: 15_000 });
    await page.goto("/ro/admin/settings");
    expect(await form.locator(`[name=${k}]`).inputValue()).toBe(original);
    await form.evaluate((f: HTMLFormElement) => {
      f.noValidate = true;
    });
  }
  // review must stay below auto.
  const auto = await field("match_auto").inputValue();
  await field("match_review").fill(auto);
  await save();
  await expect(page.locator("p[role=alert]")).toContainText("Date invalide");

  await page.goto("/ro/admin/settings");
  await field("mpn_min_length").fill(String(Number((before.value as number) ?? 4)));
  await save();
  await expect(page.getByRole("status")).toContainText("Salvat.");
  expect((await rest<{ value: unknown }[]>("settings?select=value&key=eq.mpn_min_length"))[0].value).toEqual(before.value);
});

test("users: list, search, grant and revoke admin (never your own)", async () => {
  const target = await createUser("grant-e2e");
  extraUsers.push(target);
  await page.goto("/ro/admin/users");
  await a11yBasics(page);
  const mine = page.getByRole("row").filter({ hasText: admin.user.email });
  await expect(mine.getByText("(tu)")).toBeVisible();
  await expect(mine.getByRole("button")).toHaveCount(0); // no revoke on yourself

  await page.getByLabel("Caută după e-mail").fill(target.email);
  await page.locator("main").getByRole("button", { name: "Filtrează" }).click();
  const row = page.getByRole("row").filter({ hasText: target.email });
  await page.waitForURL(/q=/);
  await expect(row).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: admin.user.email })).toHaveCount(0);
  await row.getByRole("button", { name: "Fă admin" }).click();
  await expect(page.getByRole("status")).toContainText("Rolul a fost modificat.");
  expect(await rest<unknown[]>(`user_roles?select=user_id&user_id=eq.${target.id}&role=eq.admin`)).toHaveLength(1);
  await page.getByRole("row").filter({ hasText: target.email }).getByRole("button", { name: "Retrage admin" }).click();
  await expect(page.getByRole("status")).toContainText("Rolul a fost modificat.");
  await expect.poll(async () => (await rest<unknown[]>(`user_roles?select=user_id&user_id=eq.${target.id}`)).length).toBe(0);
  // Every change is logged.
  const log = await rest<{ action: string }[]>(`moderation_log?select=action&actor_id=eq.${admin.user.id}&order=id`);
  expect(log.length).toBeGreaterThan(3);
});

test("clicks per shop: rolled-up days and today's raw clicks, bots apart, admin only", async () => {
  const [m] = await rest<{ id: number }[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-clicks-${RUN}`, name: `E2E ClickShop ${RUN}`, website: "https://shop.example" },
  });
  try {
    const [p] = await rest<{ id: number }[]>("products", { method: "POST", json: { slug: `e2e-clicks-p-${RUN}`, title: `E2E Click ${RUN}` } });
    const [o] = await rest<{ id: number }[]>("offers", {
      method: "POST",
      json: { merchant_id: m.id, product_id: p.id, external_id: `clk-${RUN}`, title: "x", url: "https://shop.example/x", price: 10 },
    });
    // Two days ago (rolled up) and today (raw): 4 + 3 human clicks, 2 bot clicks.
    const day = (n: number) =>
      new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest" }).format(new Date(Date.now() - n * 86_400_000));
    await rest("click_daily", { method: "POST", json: { day: day(2), offer_id: o.id, merchant_id: m.id, source: "product", clicks: 4, bot_clicks: 1 } });
    await rest("clicks", {
      method: "POST",
      json: [false, false, false, true].map((is_bot) => ({ offer_id: o.id, merchant_id: m.id, product_id: p.id, source: "product", is_bot })),
    });

    await page.goto("/ro/admin/clicks");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Clicuri către magazine");
    const row = page.getByTestId("click-stats").getByRole("row").filter({ hasText: `E2E ClickShop ${RUN}` });
    await expect(row.getByRole("cell").nth(0)).toHaveText("7"); // clicks
    await expect(row.getByRole("cell").nth(2)).toHaveText("2"); // bots
    await expect(row.getByRole("img")).toHaveAttribute("aria-label", /: (0, )*4, (0, )*3$/);
    // 7 days still include both; the period links switch.
    await page.getByRole("link", { name: "7 zile" }).click();
    await expect(page).toHaveURL(/zile=7$/);
    await expect(page.getByTestId("click-stats").getByRole("row").filter({ hasText: `E2E ClickShop ${RUN}` }).getByRole("cell").nth(0)).toHaveText("7");
  } finally {
    await rest(`products?slug=eq.e2e-clicks-p-${RUN}`, { method: "DELETE" }).catch(() => undefined);
    await rest(`merchants?id=eq.${m.id}`, { method: "DELETE" }).catch(() => undefined);
  }
});

test("data quality: product gaps listed most-offers first, offers without shipping per shop", async () => {
  const [m] = await rest<{ id: number }[]>("merchants", {
    method: "POST",
    json: { slug: `e2e-quality-${RUN}`, name: `E2E QualityShop ${RUN}`, website: "https://shop.example" },
  });
  const [qcat] = await rest<{ id: number; path: string }[]>("categories", {
    method: "POST",
    json: { slug: `e2e-qcat-${RUN}`, name_ro: `E2E QCat ${RUN}`, name_en: `E2E QCat ${RUN}` },
  });
  try {
    // No image, category, brand or code; offer_count raised so it sorts first among the gaps.
    const [p] = await rest<{ id: number }[]>("products", {
      method: "POST",
      json: { slug: `e2e-quality-p-${RUN}`, title: `E2E Quality ${RUN}`, offer_count: 999, min_price: 10 },
    });
    await rest("offers", {
      method: "POST",
      json: { merchant_id: m.id, product_id: p.id, external_id: `q-${RUN}`, title: "x", url: "https://shop.example/q", price: 10 },
    });

    await page.goto("/ro/admin/quality");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Calitatea datelor din catalog");
    await page.getByTestId("quality-counts").getByRole("link", { name: /Fără categorie/ }).click();
    await expect(page).toHaveURL(/problema=no_category$/);
    const first = page.getByTestId("quality-items").getByRole("row").nth(1);
    await expect(first.getByRole("rowheader")).toHaveText(`E2E Quality ${RUN}`);
    await expect(first.getByRole("cell").nth(0)).toHaveText("999");
    const shop = page.getByTestId("quality-shipping").getByRole("row").filter({ hasText: `E2E QualityShop ${RUN}` });
    await expect(shop.getByRole("cell")).toHaveText(["1", "1"]);
    // Unknown issue: no list, no error.
    await page.goto("/ro/admin/quality?problema=drop");
    await expect(page.getByTestId("quality-items")).toHaveCount(0);

    // The product links straight to the field to fix; category and a new brand are saved there.
    await page.goto("/ro/admin/quality?problema=no_category");
    await page.getByTestId("quality-items").getByRole("link", { name: `E2E Quality ${RUN}` }).click();
    await expect(page).toHaveURL((u) => u.pathname === `/ro/admin/products/${p.id}` && u.hash === "#categorie");
    const form = page.getByTestId("product-details");
    // React resets an action form after the submit, possibly after the next fill: start each step from a fresh page.
    const open = () => page.goto(`/ro/admin/products/${p.id}`);
    const save = async () => {
      const posted = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/admin/products/"));
      await form.getByRole("button", { name: "Salvează" }).click();
      await posted;
    };
    const flash = page.locator("p[role=alert], p[role=status]");
    await form.getByLabel("Categorie").fill("nu-exista-e2e");
    await save();
    await expect(flash).toHaveText("Nu a fost găsit.");
    // Both empty, a placeholder brand, or no letter / digit: refused, nothing saved.
    await open();
    await save();
    await expect(flash).toHaveText("Date invalide. Verifică câmpurile.");
    for (const junk of ["N/A", "!!!"]) {
      await open();
      await form.getByLabel("Brand").fill(junk);
      await save();
      await expect(flash, junk).toHaveText("Date invalide. Verifică câmpurile.");
    }
    expect((await rest<{ brand_id: number | null }[]>(`products?id=eq.${p.id}&select=brand_id`))[0].brand_id).toBeNull();
    // Path matched case-insensitively and without surrounding slashes.
    await open();
    await form.getByLabel("Categorie").fill(` /${qcat.path.toUpperCase()}/ `);
    await form.getByLabel("Brand").fill(`  E2E  QBrand ${RUN} `);
    await save();
    await expect(flash).toHaveText("Salvat.");
    const [saved] = await rest<{ category_id: number; brand: { name: string } }[]>(
      `products?id=eq.${p.id}&select=category_id,brand:brands(name)`,
    );
    expect(saved).toEqual({ category_id: qcat.id, brand: { name: `E2E QBrand ${RUN}` } });
    await open();
    await expect(form.getByLabel("Categorie")).toHaveValue(qcat.path);
    // An empty field keeps the saved value.
    await form.getByLabel("Brand").fill("");
    await save();
    await expect(flash).toHaveText("Salvat.");
    await open();
    await expect(form.getByLabel("Brand")).toHaveValue(`E2E QBrand ${RUN}`);
    await page.goto("/ro/admin/quality?problema=no_brand");
    await expect(page.getByTestId("quality-items").getByRole("link", { name: `E2E Quality ${RUN}` })).toHaveCount(0);
  } finally {
    await rest(`products?slug=eq.e2e-quality-p-${RUN}`, { method: "DELETE" }).catch(() => undefined);
    await rest(`merchants?id=eq.${m.id}`, { method: "DELETE" }).catch(() => undefined);
    await rest(`categories?id=eq.${qcat.id}`, { method: "DELETE" }).catch(() => undefined);
    await rest(`brands?name=eq.${encodeURIComponent(`E2E QBrand ${RUN}`)}`, { method: "DELETE" }).catch(() => undefined);
  }
});
