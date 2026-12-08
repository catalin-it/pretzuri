/**
 * Price alert decision rules. The authoritative implementation is SQL (public.evaluate_price_alerts, migration 0012);
 * this mirror documents the rules, is unit-tested and is used by the UI to explain an alert's state.
 *  - price = lowest TOTAL price (price + shipping) of the product's active offers that are not out of stock;
 *  - fire when price <= target;
 *  - after a notification, fire again only if the price drops below the last notified price, or after 7 days.
 * Variants (migration 0051, DECISIONS "Price alert variants"):
 *  - drop: target = dropThreshold(reference); after a notification the reference becomes the notified price;
 *  - stock: fires once as soon as a price exists (an available offer), then the alert switches itself off.
 */
export type AlertKind = "target" | "drop" | "stock";
export const ALERT_KINDS: readonly AlertKind[] = ["target", "drop", "stock"];

/** "Any drop" threshold: at least 1 leu and at least 1 % below the reference (SQL alert_drop_threshold). */
export function dropThreshold(ref: number): number {
  // In whole bani, rounded DOWN (as SQL floor): the drop is never smaller than 1 leu / 1 %.
  const cents = Math.round(ref * 100);
  return Math.max(1, Math.floor(cents - Math.max(100, cents / 100) + 1e-6)) / 100;
}
export const RENOTIFY_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export type AlertState = {
  kind?: AlertKind;
  isActive: boolean;
  targetPrice: number;
  lastNotifiedAt: string | Date | null;
  lastNotifiedPrice: number | null;
};

export type OfferForAlert = { totalPrice: number; isActive: boolean; availability: string };

export function alertPrice(offers: OfferForAlert[]): number | null {
  const prices = offers.filter((o) => o.isActive && o.availability !== "out_of_stock").map((o) => o.totalPrice);
  return prices.length ? Math.min(...prices) : null;
}

export function shouldNotify(alert: AlertState, price: number | null, now: Date = new Date()): boolean {
  if (!alert.isActive || price === null) return false;
  if (alert.kind === "stock") return true;
  if (price > alert.targetPrice) return false;
  if (alert.kind === "drop") return true;
  if (alert.lastNotifiedAt === null) return true;
  if (alert.lastNotifiedPrice !== null && price < alert.lastNotifiedPrice) return true;
  return now.getTime() - new Date(alert.lastNotifiedAt).getTime() > RENOTIFY_AFTER_MS;
}

export type AlertStatus = "paused" | "waiting" | "reached" | "waiting_drop" | "waiting_stock";

export function alertStatus(alert: AlertState, currentPrice: number | null): AlertStatus {
  if (!alert.isActive) return "paused";
  if (alert.kind === "drop") return "waiting_drop";
  if (alert.kind === "stock") return "waiting_stock";
  return currentPrice !== null && currentPrice <= alert.targetPrice ? "reached" : "waiting";
}

/** Suggested target for a new alert: 5% under the current lowest price, rounded down to whole lei. */
export function suggestedTarget(currentPrice: number | null): number | null {
  if (currentPrice === null || currentPrice <= 1) return null;
  return Math.max(1, Math.floor(currentPrice * 0.95));
}
