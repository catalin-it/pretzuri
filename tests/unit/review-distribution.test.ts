import { describe, expect, it } from "vitest";
import { distributionRows } from "@/lib/reviews/distribution";

describe("distributionRows", () => {
  it("5..1 with whole percentages", () => {
    const d = distributionRows([3, 1, 0, 0, 1]);
    expect(d.total).toBe(5);
    expect(d.rows).toEqual([
      { stars: 5, count: 3, pct: 60 },
      { stars: 4, count: 1, pct: 20 },
      { stars: 3, count: 0, pct: 0 },
      { stars: 2, count: 0, pct: 0 },
      { stars: 1, count: 1, pct: 20 },
    ]);
  });
  it("empty and bad input", () => {
    expect(distributionRows([]).total).toBe(0);
    expect(distributionRows([NaN, -2, 1.7]).rows.map((r) => r.count)).toEqual([0, 0, 1, 0, 0]);
  });
});
