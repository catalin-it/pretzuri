// Price change of a favorite since it was added (favorites.price_at_add, migration 0054) versus the current lowest
// price. Plain user-relative information, not a reduction claim: no "was/now" price pair, no badge.

export type PriceSince = { dir: "down" | "up" | "same"; amount: number; pct: number };

export function priceSince(atAdd: number | null, current: number | null): PriceSince | null {
  if (atAdd === null || current === null || !(atAdd > 0) || !Number.isFinite(current)) return null;
  const cents = Math.round(current * 100) - Math.round(atAdd * 100);
  if (cents === 0) return { dir: "same", amount: 0, pct: 0 };
  const amount = Math.abs(cents) / 100;
  // One decimal, never shown as 0 for a real change.
  const pct = Math.max(0.1, Math.round((amount / atAdd) * 1000) / 10);
  return { dir: cents < 0 ? "down" : "up", amount, pct };
}
