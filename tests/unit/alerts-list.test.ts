import { describe, expect, it } from "vitest";
import {
  alertsHref,
  filterCounts,
  matchesFilter,
  parseAlertFilter,
  parseAlertSort,
  sortAlerts,
  targetGap,
  type ListedAlert,
} from "@/lib/alerts/list";

const a = (title: string, o: Partial<ListedAlert> & { price?: number | null } = {}): ListedAlert => ({
  kind: o.kind ?? "target",
  is_active: o.is_active ?? true,
  target_price: o.target_price ?? 100,
  last_notified_at: o.last_notified_at ?? null,
  product: { title, min_price: o.price === undefined ? 120 : o.price },
});

describe("alerts list", () => {
  it("parses params with safe defaults", () => {
    expect(parseAlertFilter("pauza")).toBe("pauza");
    expect(parseAlertFilter(["active", "x"])).toBe("active");
    expect(parseAlertFilter("drop table")).toBe("toate");
    expect(parseAlertSort(undefined)).toBe("recente");
    expect(parseAlertSort("aproape")).toBe("aproape");
  });

  it("filters and counts", () => {
    const list = [a("A"), a("B", { is_active: false }), a("C", { last_notified_at: "2026-12-01T00:00:00Z" })];
    expect(filterCounts(list)).toEqual({ toate: 3, active: 2, pauza: 1, notificate: 1 });
    expect(list.filter((x) => matchesFilter(x, "pauza")).map((x) => x.product.title)).toEqual(["B"]);
  });

  it("gap only for active target alerts with a price", () => {
    expect(targetGap(a("A", { price: 110 }))).toBeCloseTo(0.1);
    expect(targetGap(a("A", { price: "90" as unknown as number }))).toBeCloseTo(-0.1);
    expect(targetGap(a("A", { price: null }))).toBeNull();
    expect(targetGap(a("A", { kind: "drop" }))).toBeNull();
    expect(targetGap(a("A", { is_active: false }))).toBeNull();
  });

  it("sorts closest first, others after in original order; by title with ro collation", () => {
    const list = [
      a("far", { price: 200 }),
      a("stock", { kind: "stock", price: null }),
      a("reached", { price: 95 }),
      a("paused", { is_active: false, price: 100 }),
      a("near", { price: 105 }),
    ];
    expect(sortAlerts(list, "aproape").map((x) => x.product.title)).toEqual(["reached", "near", "far", "stock", "paused"]);
    expect(sortAlerts(list, "recente")).toEqual(list);
    const named = [a("Țeava"), a("ac 10"), a("Ac 9"), a("Zar")];
    expect(sortAlerts(named, "produs").map((x) => x.product.title)).toEqual(["Ac 9", "ac 10", "Țeava", "Zar"]);
  });

  it("builds links without default params", () => {
    expect(alertsHref("toate", "recente")).toBe("/cont/alerte");
    expect(alertsHref("pauza", "aproape")).toBe("/cont/alerte?stare=pauza&ordine=aproape");
  });
});
