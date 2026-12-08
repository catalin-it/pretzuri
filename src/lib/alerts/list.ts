// Filter and sort for the account alerts page (/cont/alerte). Pure functions over the rows getAlerts() returns, so
// the page stays server-rendered (plain links, works without JavaScript) and the rules are unit-tested.

export const ALERT_FILTERS = [
  "toate",
  "active",
  "pauza",
  "notificate",
] as const;
export type AlertFilter = (typeof ALERT_FILTERS)[number];

export const ALERT_SORTS = ["recente", "aproape", "produs"] as const;
export type AlertSort = (typeof ALERT_SORTS)[number];

export type ListedAlert = {
  kind: "target" | "drop" | "stock";
  is_active: boolean;
  target_price: number;
  last_notified_at: string | null;
  product: { title: string; min_price: number | string | null };
};

const first = (v: string | string[] | undefined) =>
  Array.isArray(v) ? v[0] : v;

export function parseAlertFilter(
  v: string | string[] | undefined,
): AlertFilter {
  const s = first(v);
  return (ALERT_FILTERS as readonly string[]).includes(s ?? "")
    ? (s as AlertFilter)
    : "toate";
}

export function parseAlertSort(v: string | string[] | undefined): AlertSort {
  const s = first(v);
  return (ALERT_SORTS as readonly string[]).includes(s ?? "")
    ? (s as AlertSort)
    : "recente";
}

export function matchesFilter(a: ListedAlert, f: AlertFilter): boolean {
  if (f === "active") return a.is_active;
  if (f === "pauza") return !a.is_active;
  if (f === "notificate") return a.last_notified_at !== null;
  return true;
}

export function filterCounts(
  alerts: ListedAlert[],
): Record<AlertFilter, number> {
  const c = { toate: 0, active: 0, pauza: 0, notificate: 0 };
  for (const a of alerts)
    for (const f of ALERT_FILTERS) if (matchesFilter(a, f)) c[f]++;
  return c;
}

/**
 * Relative distance of the current lowest price above the target (0 or less = reached). Only active "target" alerts
 * with a current price have one: "any drop" and "back in stock" alerts have no fixed target to be close to.
 */
export function targetGap(a: ListedAlert): number | null {
  if (
    !a.is_active ||
    a.kind !== "target" ||
    a.product.min_price === null ||
    a.target_price <= 0
  )
    return null;
  return (Number(a.product.min_price) - a.target_price) / a.target_price;
}

/**
 * Sorts a copy. "recente" keeps the input order (getAlerts returns newest first). "aproape": smallest gap first,
 * alerts without a gap after them in input order. "produs": product title, Romanian collation.
 */
export function sortAlerts<T extends ListedAlert>(
  alerts: T[],
  s: AlertSort,
): T[] {
  const indexed = alerts.map((a, i) => ({ a, i }));
  if (s === "produs") {
    const coll = new Intl.Collator("ro", {
      sensitivity: "base",
      numeric: true,
    });
    indexed.sort(
      (x, y) => coll.compare(x.a.product.title, y.a.product.title) || x.i - y.i,
    );
  } else if (s === "aproape") {
    indexed.sort((x, y) => {
      const gx = targetGap(x.a);
      const gy = targetGap(y.a);
      if (gx === null && gy === null) return x.i - y.i;
      if (gx === null) return 1;
      if (gy === null) return -1;
      return gx - gy || x.i - y.i;
    });
  }
  return indexed.map((x) => x.a);
}

export function alertsHref(f: AlertFilter, s: AlertSort): string {
  const q = new URLSearchParams();
  if (f !== "toate") q.set("stare", f);
  if (s !== "recente") q.set("ordine", s);
  const qs = q.toString();
  return qs ? `/cont/alerte?${qs}` : "/cont/alerte";
}
