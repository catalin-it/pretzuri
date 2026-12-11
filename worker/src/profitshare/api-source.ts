// Profitshare affiliate API as a feed source: feed_sources.type = 'profitshare' with the url
//   https://api.profitshare.ro/affiliate-products/?filters[advertiser]=<advertiser id>
// Products are read page by page (20 per page) and mapped like a feed row, so the rest of the pipeline (normalize,
// brand/category, matching, upsert, expiry, Omnibus price history) is unchanged.
// Documented product fields (apidoc + the MIT go-profitshare client): link, name, description, image, image_original,
// price (without VAT), price_vat, price_discounted, brand_name, part_number, category_name, free_shipping,
// last_update, advertiser_id, advertiser_name. No product id, EAN, currency or availability is documented, so:
// - the external id is derived from the shop link (stable while the shop keeps the URL);
// - currency is RON (Profitshare advertisers sell in Romania; the shop feed spec has RON only);
// - availability stays "unknown" unless the API sends a field for it.
// `link` is used as the affiliate URL when it already points to profitshare.ro; otherwise tracking links are
// created with POST affiliate-links (cached per shop URL from the offers of this source, so each URL is created once).
import crypto from "node:crypto";
import type { Adapter, FlatRecord, RawOffer, SourceOptions } from "../adapters/types.js";
import { mapRecord, normKey, resolveFieldMap } from "../adapters/map.js";
import type { RowEvent } from "../adapters/index.js";
import type { ProfitshareClient } from "./client.js";

export const API_HOST = "api.profitshare.ro";

/** Advertiser id of an API feed source url, or null when the url is not a Profitshare API source. */
export function apiAdvertiserId(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.hostname !== API_HOST || !/^\/affiliate-products\/?$/.test(u.pathname)) return null;
  const id = u.searchParams.get("filters[advertiser]") ?? u.searchParams.get("advertiser");
  return id && /^\d{1,12}$/.test(id) ? id : null;
}

/** "//host/x" and "http://host/x" -> "https://host/x" (Profitshare serves its links over https); else unchanged. */
export function toHttps(v: string | undefined): string | null {
  if (!v) return null;
  if (v.startsWith("//")) return `https:${v}`;
  return v.replace(/^http:\/\//i, "https://");
}

export function isTrackingLink(link: string): boolean {
  try {
    const u = new URL(link);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    return h === "profitshare.ro" || h.endsWith(".profitshare.ro");
  } catch {
    return false;
  }
}

/** Campaign / click parameters that do not identify the product. */
const TRACKING_PARAM = /^(utm_\w+|gclid|fbclid|msclkid|ref|affid|aff_id|click_id|clickid|ps_\w+)$/i;

/** Stable external id from the shop URL (scheme, host case, trailing slash, fragment and tracking params ignored). */
export function externalIdFromUrl(link: string): string {
  let key = link.trim();
  try {
    const u = new URL(key);
    for (const k of [...u.searchParams.keys()]) if (TRACKING_PARAM.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    key = `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    /* keep the raw text */
  }
  return `u-${crypto.createHash("sha1").update(key).digest("hex").slice(0, 20)}`;
}

function scalar(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  return undefined;
}

/** One API product -> flat record (normalized keys, scalar values only; nested objects are ignored). */
export function flattenProduct(p: Record<string, unknown>): FlatRecord {
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(p)) {
    const s = scalar(v);
    if (s !== undefined) fields[normKey(k)] = s.trim();
  }
  return { fields };
}

/**
 * Field map of API products. Candidates after the documented names cover names the live API may use instead
 * (checked with tools/profitshare-probe.ts); feed_sources.options.field_map still overrides any of them.
 */
export const apiFieldMap: Adapter["fieldMap"] = {
  id: ["product_id", "id", "product_code", "code", "ps_external_id"],
  title: ["name", "product_name", "title"],
  description: ["description", "product_description"],
  gtin: ["ean", "gtin", "product_ean", "barcode"],
  brand: ["brand_name", "brand", "manufacturer"],
  // Live data (2026-12-11): part_number is the shop's own product code (unique per row, e.g. "356641", "SWP2"), not
  // the manufacturer's: using it as MPN could match products of different shops wrongly. Opt in per source with
  // options.field_map {"mpn": "part_number"} where a shop sends real manufacturer codes.
  mpn: ["manufacturer_code", "mpn", "model"],
  category: ["category_name", "category"],
  price: ["price_vat", "product_price_vat"],
  // price_discounted is not documented (string in the Go client, with or without VAT unknown): not used as a
  // price until the live data shows what it is (DECISIONS "Profitshare API").
  oldPrice: ["price_old_vat", "old_price_vat"],
  currency: ["currency"],
  availability: ["availability", "stock", "product_availability"],
  active: ["active", "status_active"],
  shippingCost: ["shipping_cost"],
  shippingDays: ["shipping_days", "delivery_time"],
  url: ["ps_shop_url"],
  // shipping_cost "0" is set from free_shipping = 1 before mapping.
  affiliateUrl: ["ps_affiliate_url"],
  imageUrl: ["image_original", "image", "image_url"],
};

export interface ApiReadOptions {
  /** Shop URL -> tracking link already stored for this source (avoids creating links again). */
  knownLinks?: Map<string, string>;
  /** Create missing tracking links with POST affiliate-links (off: offers keep only the shop URL). */
  createLinks?: boolean;
  /** URLs per affiliate-links call. */
  linkBatch?: number;
  /** Safety cap (20 products per page). */
  maxPages?: number;
  signal?: AbortSignal;
  /** Filled while reading: what happened to the tracking links (for the run notes). */
  stats?: ApiReadStats;
}

export interface ApiReadStats {
  pages: number;
  /** Rows skipped because an earlier row had the same shop link (shop duplicates / variants on one page). */
  duplicateLinks: number;
  /** Tracking links sent by the API with the product (affiliate_link). */
  linksGiven: number;
  linksReused: number;
  linksCreated: number;
  linksMissing: number;
  linkError: string | null;
}

export function emptyApiStats(): ApiReadStats {
  return { pages: 0, duplicateLinks: 0, linksGiven: 0, linksReused: 0, linksCreated: 0, linksMissing: 0, linkError: null };
}

/** Streams the products of one advertiser as RowEvents (same contract as readOffers for files). */
export async function* readProfitshareApi(
  client: Pick<ProfitshareClient, "productsPage" | "createLinks">,
  advertiserId: string,
  options: SourceOptions = {},
  o: ApiReadOptions = {},
): AsyncGenerator<RowEvent> {
  const map = resolveFieldMap(apiFieldMap, options);
  const known = o.knownLinks ?? new Map<string, string>();
  const stats = o.stats ?? emptyApiStats();
  const maxPages = o.maxPages ?? 10_000;
  const batchSize = Math.min(100, Math.max(1, o.linkBatch ?? 50));
  let createLinks = o.createLinks ?? true;
  let row = 0;
  let total = 1;
  // One offer per shop page: later rows with the same link are the shop's duplicates or variants sold on that page.
  const seenLinks = new Set<string>();
  for (let page = 1; page <= total; page++) {
    if (page > maxPages) throw new Error(`Profitshare advertiser ${advertiserId}: more than ${maxPages} pages`);
    const res = await client.productsPage(advertiserId, page, o.signal);
    stats.pages++;
    // A short or inconsistent answer must fail the run (no expiry), never look like a smaller catalog.
    if (!Number.isFinite(res.totalPages)) {
      if (page === 1 && res.products.length < res.recordsPerPage) total = 1;
      else throw new Error(`Profitshare advertiser ${advertiserId}: page ${page} has no total_pages`);
    } else if (res.totalPages < page && res.products.length) {
      throw new Error(`Profitshare advertiser ${advertiserId}: page ${page} has products but total_pages is ${res.totalPages}`);
    } else total = res.totalPages;
    if (page <= total && !res.products.length) {
      throw new Error(`Profitshare advertiser ${advertiserId}: page ${page} of ${total} is empty`);
    }
    const recs: FlatRecord[] = [];
    for (const p of res.products) {
      const r = flattenProduct(p);
      const l = r.fields.link ? externalIdFromUrl(r.fields.link) : null;
      if (l && seenLinks.has(l)) {
        stats.duplicateLinks++;
        continue;
      }
      if (l) seenLinks.add(l);
      recs.push(r);
    }

    // Shop URL and tracking link of each product.
    const shopUrl = (r: FlatRecord) => r.fields.link ?? r.fields.url ?? r.fields.product_url ?? "";
    const missing: string[] = [];
    for (const r of recs) {
      const link = shopUrl(r);
      if (!link) continue;
      // free_shipping = 1: delivery is free (0 lei); 0 says nothing about the cost.
      if (r.fields.free_shipping === "1" && !r.fields.shipping_cost) r.fields.shipping_cost = "0";
      // The live API sends a ready tracking link per product (affiliate_link, protocol-relative "//app.profitshare.ro/
      // lps/..."): kept unchanged (terms art. 4.12), only the scheme is added.
      const given = toHttps(r.fields.affiliate_link);
      if (given && isTrackingLink(given)) {
        r.fields.ps_shop_url = link;
        r.fields.ps_affiliate_url = given;
        r.fields.ps_external_id = externalIdFromUrl(link);
        stats.linksGiven++;
        continue;
      }
      if (isTrackingLink(link)) {
        r.fields.ps_affiliate_url = link;
        // The shop URL is unknown: the tracking link doubles as the product URL.
        r.fields.ps_shop_url = link;
      } else {
        r.fields.ps_shop_url = link;
        const k = known.get(link);
        if (k) {
          r.fields.ps_affiliate_url = k;
          stats.linksReused++;
        } else missing.push(link);
      }
      r.fields.ps_external_id = externalIdFromUrl(link);
    }
    if (createLinks && missing.length) {
      const unique = [...new Set(missing)];
      for (let i = 0; i < unique.length && createLinks; i += batchSize) {
        const chunk = unique.slice(i, i + batchSize);
        try {
          const made = await client.createLinks(chunk, o.signal);
          for (const [url, ps] of made) if (isTrackingLink(ps)) known.set(url, ps);
          stats.linksCreated += [...made.values()].filter(isTrackingLink).length;
        } catch (e) {
          // Without tracking links the offers still import (no "Link afiliat" label, plain nofollow link).
          stats.linkError = e instanceof Error ? e.message : String(e);
          createLinks = false;
        }
      }
      for (const r of recs) {
        const s = r.fields.ps_shop_url;
        if (s && !r.fields.ps_affiliate_url && known.has(s)) r.fields.ps_affiliate_url = known.get(s)!;
      }
    }
    for (const r of recs) {
      row++;
      if (r.fields.ps_shop_url && !r.fields.ps_affiliate_url) stats.linksMissing++;
      const offer: RawOffer = mapRecord(r, map);
      yield { row, offer };
    }
  }
}
