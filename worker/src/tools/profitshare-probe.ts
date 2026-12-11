// Prints the shape of the real Profitshare API data (advertisers, feeds, product field names) without secrets:
// URLs are reduced to their host, values are truncated. Run inside the worker container (credentials from its env):
//   docker exec pretzuri-dev-worker-worker-1 node dist/tools/profitshare-probe.js [advertiserId]
import { apiErrorCode, credentialsFromEnv, ProfitshareClient } from "../profitshare/client.js";

const host = (u: unknown) => {
  if (typeof u !== "string" || !u) return u;
  try {
    const x = new URL(u.startsWith("//") ? `https:${u}` : u);
    return `${x.protocol}//${x.host}/… (path ${x.pathname.length} chars, query ${x.search ? "yes" : "no"})`;
  } catch {
    return "<not a url>";
  }
};
const short = (k: string, v: unknown) =>
  /link|url|image/i.test(k) ? host(v) : typeof v === "string" && v.length > 80 ? `${v.slice(0, 80)}…` : v;

async function main() {
  const creds = credentialsFromEnv();
  if (!creds) throw new Error("PROFITSHARE_API_USER / PROFITSHARE_API_KEY are not set in this container");
  if (process.argv[2] === "--sign-test") {
    // Which documented form of the signed string does the server accept? (one GET per variant, no data printed)
    const variants: Record<string, (m: string, r: string, q: string, u: string, d: string) => string> = {
      query_omitted: (m, r, _q, u, d) => `${m}${r}/${u}${d}`,
      query_slash_qmark: (m, r, q, u, d) => (q ? `${m}${r}/?${q}/${u}${d}` : `${m}${r}/${u}${d}`),
      query_qmark: (m, r, q, u, d) => (q ? `${m}${r}?${q}/${u}${d}` : `${m}${r}/${u}${d}`),
    };
    for (const [name, fn] of Object.entries(variants)) {
      const vc = new ProfitshareClient(creds, { signString: fn, maxRetries: 0 });
      const ok = await vc.feeds(1).then((f) => `OK (feeds ${f.length})`).catch((e: Error) => e.message);
      const pr = await vc.productsPage(process.argv[3] ?? "0", 1).then((p) => `OK (${p.products.length} products, ${p.totalPages} pages)`).catch((e: Error) => e.message);
      console.log(`${name}: feeds ${ok}; products ${pr}`);
    }
    return;
  }
  const c = new ProfitshareClient(creds);
  if (process.argv[2] === "--raw-status") {
    // Raw affiliate_statuses values per advertiser (no URLs), to check how "approved" is encoded.
    const res = (await c.request("GET", "affiliate-advertisers")) as unknown;
    const list = (Array.isArray(res) ? res : Object.values(res as object)) as Record<string, unknown>[];
    const seen = new Map<string, number>();
    for (const a of list) {
      const k = JSON.stringify(a.affiliate_statuses ?? null) + " keys=" + Object.keys(a).join(",");
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    for (const [k, n] of seen) console.log(`${n}x ${k}`);
    const sample = list.find((a) => a.last_update_products) ?? list[0]!;
    // Field names and types only: identifiers and URLs are account data.
    console.log("sample fields:", Object.entries(sample).map(([k, v]) => `${k}:${Array.isArray(v) ? "array" : typeof v}`).join(", "));
    // Raw error body of a products call (server text only, truncated).
    const logging = (async (url: string, init: RequestInit) => {
      const res = await fetch(url, init);
      const body = await res.clone().text();
      // Status and error code only (the body of a success holds full shop and tracking URLs).
      console.log(`products ${String(sample.id)}: HTTP ${res.status} ${res.ok ? "" : (apiErrorCode(body) ?? "(no error code)")}`);
      return res;
    }) as unknown as typeof fetch;
    await new ProfitshareClient(creds, { fetchImpl: logging, maxRetries: 0 }).productsPage(String(sample.id), 1).catch(() => undefined);
    return;
  }
  if (process.argv[2] === "--dups" && process.argv[3]) {
    // Why do products share an id? Counts distinct links / names / part numbers over every page (no values printed).
    const id = process.argv[3];
    const all: Record<string, unknown>[] = [];
    let total = 1;
    for (let p = 1; p <= total && p <= 200; p++) {
      const r = await c.productsPage(id, p);
      total = r.totalPages;
      all.push(...r.products);
    }
    const distinct = (f: (x: Record<string, unknown>) => unknown) => new Set(all.map((x) => JSON.stringify(f(x)))).size;
    console.log(`products ${all.length}; distinct link ${distinct((x) => x.link)}, affiliate_link ${distinct((x) => x.affiliate_link)},`
      + ` name ${distinct((x) => x.name)}, part_number ${distinct((x) => x.part_number)}, link+name ${distinct((x) => [x.link, x.name])},`
      + ` whole row ${distinct((x) => x)}`);
    const byLink = new Map<string, Record<string, unknown>[]>();
    for (const x of all) byLink.set(String(x.link), [...(byLink.get(String(x.link)) ?? []), x]);
    const dup = [...byLink.values()].find((v) => v.length > 1);
    if (dup) console.log("same link example:", JSON.stringify(dup.slice(0, 3).map((x) => ({ name: String(x.name).slice(0, 60), part_number: x.part_number, price_vat: x.price_vat, link: host(x.link) }))));
    return;
  }
  const ads = await c.advertisers();
  console.log(`advertisers: ${ads.length}`);
  for (const a of ads) console.log(`  ${a.id}\t${a.name}\t${a.category ?? ""}\tproducts=${a.lastUpdateProducts ?? "-"}\t${a.commission ?? ""}`);
  if (process.argv[2] === "--scan") {
    // Which advertisers' products can this account read? One call per advertiser with a catalog (~1.1 s each).
    for (const a of ads.filter((x) => x.lastUpdateProducts)) {
      const r = await c
        .productsPage(a.id, 1)
        .then((p) => `${p.totalPages} pages (~${p.totalPages * p.recordsPerPage} products)`)
        .catch((e: Error) => e.message);
      console.log(`scan\t${a.id}\t${a.name}\t${a.category ?? ""}\t${r}`);
    }
    return;
  }
  try {
    const feeds = await c.feeds(1);
    console.log(`feeds (page 1): ${feeds.length}`);
    for (const f of feeds)
      console.log(`  ${f.name}\t${f.type}\t${f.status}\t${f.updatedAt ?? ""}\t${host(f.link)}\t${f.advertisers.map((a) => a.id).join(",")}`);
  } catch (e) {
    console.log(`feeds: ${e instanceof Error ? e.message : e}`);
  }
  const target = process.argv[2] ?? ads.find((a) => a.lastUpdateProducts)?.id ?? ads[0]?.id;
  if (!target) return;
  const p = await c.productsPage(target, 1);
  console.log(`products of ${target}: page ${p.currentPage}/${p.totalPages}, ${p.products.length} on this page`);
  const keys = new Map<string, Set<string>>();
  for (const pr of p.products) for (const [k, v] of Object.entries(pr)) (keys.get(k) ?? keys.set(k, new Set()).get(k)!).add(Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
  console.log("product fields:", [...keys].map(([k, t]) => `${k}:${[...t].join("|")}`).join(", "));
  for (const pr of p.products.slice(0, 2)) console.log(JSON.stringify(Object.fromEntries(Object.entries(pr).map(([k, v]) => [k, short(k, v)])), null, 1));
  console.log(`requests: ${c.requests}`);
}

main().catch((e) => {
  console.error(`probe failed: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
