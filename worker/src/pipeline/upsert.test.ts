import { describe, expect, it } from "vitest";
import type { Queryable } from "../db/pool.js";
import type { Matcher } from "../matching/matcher.js";
import type { NormalizedOffer } from "../normalize/offer.js";
import { emptyCounters } from "./report.js";
import { newVariantState, writeBatch, type PreparedRow } from "./upsert.js";

/** Fake DB: no stored offers; records the rows of each offers upsert and answers them back with ids. */
function fakeDb(existing: Array<{ external_id: string; product_id: number; price: string }> = []) {
  const upserts: Array<Array<{ external_id: string; price: number; product_id: number }>> = [];
  let id = 1;
  const db = {
    query: async (sql: string, params: unknown[]) => {
      if (sql.includes("from public.offers where merchant_id")) {
        const ext = params[1] as string[];
        return {
          rows: existing
            .filter((e) => ext.includes(e.external_id))
            .map((e) => ({ id: id++, ...e, old_price: null, shipping_cost: null, shipping_days: null, availability: "in_stock", is_active: true, title: "t", url: "u", affiliate_url: null, image_url: null, gtin: null, mpn: null, category_raw: null })),
        };
      }
      if (sql.includes("insert into public.offers")) {
        const rows = JSON.parse(params[3] as string) as Array<{ external_id: string; price: number; product_id: number }>;
        upserts.push(rows);
        return { rows: rows.map((r) => ({ id: id++, external_id: r.external_id, product_id: r.product_id })) };
      }
      return { rows: [] };
    },
  } as unknown as Queryable;
  return { db, upserts };
}

/** Fake matcher: product id from the title (same title = same product). */
const matcher = {
  match: async ({ offer }: { offer: NormalizedOffer }) => ({
    productId: offer.title === "Lenjerie" ? 10 : 20,
    method: "title",
    score: 1,
    createdProduct: false,
    queue: null,
  }),
} as unknown as Matcher;

const row = (externalId: string, title: string, price: number): PreparedRow => ({
  offer: {
    externalId, title, price, url: `https://s.example.ro/${externalId}`, affiliateUrl: null, oldPrice: null, currency: "RON",
    availability: "in_stock", shippingCost: null, shippingDays: null, imageUrl: null, gtin: null, mpn: null, brandRaw: null,
    categoryRaw: null, description: null, specs: {},
  } as unknown as NormalizedOffer,
  brandId: null,
  categoryId: null,
  topSlug: null,
});

const ctx = (variants = newVariantState()) => ({ merchantId: 1, feedSourceId: 1, runStartedAt: new Date(), variants });

describe("writeBatch: one offer per shop and product", () => {
  it("keeps only the cheapest variant within a batch", async () => {
    const { db, upserts } = fakeDb();
    const c = ctx();
    await writeBatch(db, matcher, c, [row("a", "Lenjerie", 90), row("b", "Lenjerie", 75), row("c", "Lenjerie", 110), row("d", "Patura", 50)], emptyCounters(), new Set());
    expect(upserts[0]!.map((r) => r.external_id).sort()).toEqual(["b", "d"]);
    expect(c.variants.skipped).toBe(2);
    expect([...c.variants.superseded].sort()).toEqual(["a", "c"]);
  });

  it("a cheaper variant in a later batch supersedes the one already written", async () => {
    const { db, upserts } = fakeDb();
    const c = ctx();
    await writeBatch(db, matcher, c, [row("a", "Lenjerie", 90)], emptyCounters(), new Set());
    await writeBatch(db, matcher, c, [row("b", "Lenjerie", 75), row("c", "Lenjerie", 75)], emptyCounters(), new Set());
    expect(upserts.map((u) => u.map((r) => r.external_id))).toEqual([["a"], ["b"]]);
    expect([...c.variants.superseded].sort()).toEqual(["a", "c"]);
    expect(c.variants.skipped).toBe(2);
  });

  it("a stored offer keeps its product and takes part in the choice", async () => {
    const { db, upserts } = fakeDb([{ external_id: "old", product_id: 10, price: "80" }]);
    const c = ctx();
    await writeBatch(db, matcher, c, [row("old", "Lenjerie", 80), row("new", "Lenjerie", 85)], emptyCounters(), new Set());
    expect(upserts[0]!.map((r) => r.external_id)).toEqual(["old"]);
    // The stored offer of a dropped variant is deactivated after the run, not left to expiry.
    expect([...c.variants.superseded]).toEqual(["new"]);
  });

  it("an available variant beats a cheaper out-of-stock one", async () => {
    const { db, upserts } = fakeDb();
    const c = ctx();
    const oos = row("a", "Lenjerie", 50);
    (oos.offer as { availability: string }).availability = "out_of_stock";
    await writeBatch(db, matcher, c, [oos, row("b", "Lenjerie", 90), row("c", "Lenjerie", 95)], emptyCounters(), new Set());
    expect(upserts[0]!.map((r) => r.external_id)).toEqual(["b"]);
  });

  it("writes nothing when every row of the batch is a dearer variant", async () => {
    const { db, upserts } = fakeDb();
    const c = ctx();
    await writeBatch(db, matcher, c, [row("a", "Lenjerie", 10)], emptyCounters(), new Set());
    await writeBatch(db, matcher, c, [row("b", "Lenjerie", 20)], emptyCounters(), new Set());
    expect(upserts).toHaveLength(1);
  });
});
