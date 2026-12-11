// Prints the shape of the real Profitshare API data (advertisers, feeds, product field names) without secrets:
// URLs are reduced to their host, values are truncated. Run inside the worker container (credentials from its env):
//   docker exec pretzuri-dev-worker-worker-1 node dist/tools/profitshare-probe.js [advertiserId]
import { credentialsFromEnv, ProfitshareClient } from "../profitshare/client.js";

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
  const c = new ProfitshareClient(creds);
  const ads = await c.advertisers();
  console.log(`advertisers: ${ads.length}`);
  for (const a of ads) console.log(`  ${a.id}\t${a.name}\t${a.category ?? ""}\tactive=${a.active} approved=${a.approved}\t${host(a.url)}`);
  try {
    const feeds = await c.feeds(1);
    console.log(`feeds (page 1): ${feeds.length}`);
    for (const f of feeds)
      console.log(`  ${f.name}\t${f.type}\t${f.status}\t${f.updatedAt ?? ""}\t${host(f.link)}\t${f.advertisers.map((a) => a.id).join(",")}`);
  } catch (e) {
    console.log(`feeds: ${e instanceof Error ? e.message : e}`);
  }
  const target = process.argv[2] ?? ads.find((a) => a.approved)?.id ?? ads[0]?.id;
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
