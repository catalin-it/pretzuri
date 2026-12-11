// Prints the shape of the real 2Performant affiliate API data without secrets (no tokens, codes or full URLs):
//   docker exec pretzuri-dev-worker-worker-1 node dist/tools/twoperformant-probe.js [--programs | --apply-list | --feed <id>]
import { tpCredentialsFromEnv, TwoPerformantClient, type TpProgram } from "../twoperformant/client.js";

const host = (u: string | null) => {
  if (!u) return "";
  try {
    return new URL(u.startsWith("//") ? `https:${u}` : u).host;
  } catch {
    return "<not a url>";
  }
};

async function all<T>(fetchPage: (p: number) => Promise<{ items: T[]; pages: number }>, max = 60): Promise<T[]> {
  const out: T[] = [];
  for (let p = 1, pages = 1; p <= pages && p <= max; p++) {
    const r = await fetchPage(p);
    out.push(...r.items);
    pages = r.pages;
  }
  return out;
}

const line = (p: TpProgram) =>
  `${p.id}\t${p.name}\t${host(p.mainUrl)}\t${p.category ?? ""}\trel=${p.relation ?? "-"}\tcomparator=${p.comparator ?? "?"}\tfeeds=${p.productFeedsCount}\tproducts=${p.productsCount}\t${p.commission ?? ""}`;

async function main() {
  const creds = tpCredentialsFromEnv();
  if (!creds) throw new Error("TWOPERFORMANT_* credentials are not set in this container");
  const c = new TwoPerformantClient(creds);
  await c.signIn();
  console.log(`signed in; aff code present: ${c.affCode ? "yes" : "no"}; user key sent: ${creds.userKey ? "yes" : "no"}`);
  const mode = process.argv[2] ?? "--programs";

  if (mode === "--programs") {
    for (const rel of ["accepted", "pending", "rejected"]) {
      const list = await all((p) => c.programs(p, rel));
      console.log(`${rel}: ${list.length}`);
      for (const p of list) console.log(`  ${line(p)}`);
    }
    const feeds = await all((p) => c.productFeeds(p));
    console.log(`product feeds visible: ${feeds.length}`);
    for (const f of feeds) console.log(`  feed ${f.id}\t${f.name.slice(0, 60)}\tprogram=${f.programId}\tproducts=${f.productsCount}\t${f.updatedAt ?? ""}`);
  } else if (mode === "--apply-list") {
    // Programs not applied to yet, with a product feed, that do not refuse price comparators.
    const list = (await all((p) => c.programs(p, "not_applied"), 100)).filter((p) => p.productFeedsCount > 0 && p.comparator !== "no");
    list.sort((a, b) => b.productsCount - a.productsCount);
    console.log(`not applied, with feeds, comparator not refused: ${list.length}`);
    for (const p of list) console.log(`  ${line(p)}`);
  } else if (mode === "--shape" && process.argv[3]) {
    // Shape of structured_image_urls (keys only) and the largest accepted page size.
    const r = await c.feedProducts(Number(process.argv[3]), 1, Number(process.argv[4] ?? 50));
    const img = r.items[0]?.structured_image_urls;
    console.log(`perpage ${process.argv[4] ?? 50} -> ${r.items.length} items, pages ${r.pages}`);
    console.log("structured_image_urls:", JSON.stringify(Array.isArray(img) ? img.slice(0, 1).map((x) => (x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "object" && v ? Object.keys(v) : typeof v])) : typeof x)) : typeof img));
    const withGtin = r.items.filter((x) => x.gtin).length;
    const withOld = r.items.filter((x) => x.old_price).length;
    const inactive = r.items.filter((x) => x.active === false).length;
    console.log(`of ${r.items.length}: gtin ${withGtin}, old_price ${withOld}, inactive ${inactive}, url scheme ${new Set(r.items.map((x) => String(x.url).split(":")[0])).size === 1 ? String(r.items[0]?.url).split(":")[0] : "mixed"}`);
  } else if (mode === "--feed" && process.argv[3]) {
    const r = await c.feedProducts(Number(process.argv[3]), 1, 5);
    console.log(`feed ${process.argv[3]}: page 1/${r.pages}, ${r.items.length} items`);
    const keys = new Map<string, Set<string>>();
    for (const pr of r.items) for (const [k, v] of Object.entries(pr)) (keys.get(k) ?? keys.set(k, new Set()).get(k)!).add(Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
    console.log("product fields:", [...keys].map(([k, t]) => `${k}:${[...t].join("|")}`).join(", "));
    const p = r.items[0];
    if (p)
      console.log(JSON.stringify(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, /url|link|image/i.test(k) ? (typeof v === "string" ? host(v) : Array.isArray(v) ? `array(${v.length})` : typeof v) : typeof v === "string" && v.length > 80 ? `${v.slice(0, 80)}…` : k === "unique_code" ? "<code>" : v])), null, 1));
  }
  console.log(`requests: ${c.requests}`);
}

main().catch((e) => {
  console.error(`probe failed: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
