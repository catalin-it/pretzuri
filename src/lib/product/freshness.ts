// When the shops' feeds last confirmed this product's offers (offers.last_seen_at, set on every import that still
// contains the offer). Shown on the product page so visitors can judge how current the prices are.

/** Latest last_seen_at among the offers, as an ISO string; null when there is none. */
export function latestOfferCheck(offers: { last_seen_at: string | null }[]): string | null {
  let best: number | null = null;
  let iso: string | null = null;
  for (const o of offers) {
    if (!o.last_seen_at) continue;
    const t = Date.parse(o.last_seen_at);
    if (Number.isNaN(t)) continue;
    if (best === null || t > best) {
      best = t;
      iso = new Date(t).toISOString();
    }
  }
  return iso;
}
