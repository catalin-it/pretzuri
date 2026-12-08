import { describe, expect, it } from "vitest";
import { groupAlertSeries } from "@/lib/alerts/series";

describe("groupAlertSeries", () => {
  it("groups per product, orders by day, keeps low/high", () => {
    const m = groupAlertSeries([
      { product_id: 2, day: "2026-12-08", min_price: "90.00" },
      { product_id: 1, day: "2026-12-07", min_price: 10 },
      { product_id: 2, day: "2026-12-06", min_price: "100.00" },
      { product_id: 2, day: "2026-12-07", min_price: "95.5" },
      { product_id: 3, day: "2026-12-07", min_price: "x" },
    ]);
    expect(m.get(2)).toEqual({ values: [100, 95.5, 90], low: 90, high: 100 });
    expect(m.get(1)).toEqual({ values: [10], low: 10, high: 10 });
    expect(m.has(3)).toBe(false);
  });
});
