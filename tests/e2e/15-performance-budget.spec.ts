import zlib from "node:zlib";
import { expect, test } from "./helpers/fixtures";
import { rest } from "./helpers/api";

// Performance budget (DECISIONS "Performance budget"): per key page, the HTML is <= 30 KB gzip and the JavaScript it
// loads is <= 300 KB gzip; the server answers within 3 s even on the shared NAS (a guard against an accidental
// N+1 or an uncached heavy RPC, not a speed benchmark). Sizes are gzip of the bytes served, as a browser receives them.

const HTML_GZ_MAX = 30 * 1024;
const JS_GZ_MAX = 300 * 1024;
const SERVER_MS_MAX = 3_000;

const gz = (b: Buffer | string) => zlib.gzipSync(b).length;

test("key pages stay within the HTML / JS / server time budget", async ({ request }) => {
  test.setTimeout(180_000);
  const [p] = await rest<{ slug: string }[]>("products?select=slug&status=eq.active&offer_count=gte.2&order=id&limit=1");
  const [m] = await rest<{ slug: string }[]>("merchants?select=slug&is_active=eq.true&order=id&limit=1");
  const [c] = await rest<{ path: string }[]>("categories?select=path&parent_id=is.null&order=id&limit=1");
  const brands = await rest<{ slug: string }[]>("rpc/brand_product_counts", { method: "POST", json: {} });
  const pages = [
    "/ro",
    `/ro/p/${p.slug}`,
    `/ro/c/${c.path}`,
    `/ro/magazin/${m.slug}`,
    "/ro/reduceri",
    "/ro/cautare?q=telefon",
    ...(brands[0] ? [`/ro/brand/${brands[0].slug}`] : []),
  ];
  const jsSize = new Map<string, number>();
  const report: string[] = [];
  for (const path of pages) {
    await request.get(path); // warm-up: the first hit may compile or fill a cache
    const t0 = Date.now();
    const res = await request.get(path);
    const ms = Date.now() - t0;
    expect(res.status(), path).toBe(200);
    const html = await res.text();
    const scripts = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((x) => x[1]))];
    let js = 0;
    for (const s of scripts) {
      if (!jsSize.has(s)) jsSize.set(s, gz(Buffer.from(await (await request.get(s)).body())));
      js += jsSize.get(s) ?? 0;
    }
    const htmlGz = gz(html);
    report.push(`${path}: ${ms} ms, html ${(htmlGz / 1024).toFixed(1)} KB, js ${(js / 1024).toFixed(0)} KB`);
    expect.soft(htmlGz, `${path} HTML gzip`).toBeLessThanOrEqual(HTML_GZ_MAX);
    expect.soft(js, `${path} JS gzip`).toBeLessThanOrEqual(JS_GZ_MAX);
    expect.soft(ms, `${path} server time`).toBeLessThanOrEqual(SERVER_MS_MAX);
  }
  test.info().annotations.push({ type: "budget", description: report.join(" | ") });
});
