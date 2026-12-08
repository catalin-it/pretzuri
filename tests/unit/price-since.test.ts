import { describe, expect, it } from "vitest";
import { priceSince } from "@/lib/account/price-since";

describe("priceSince", () => {
  it("is null without both prices", () => {
    expect(priceSince(null, 10)).toBeNull();
    expect(priceSince(10, null)).toBeNull();
    expect(priceSince(0, 10)).toBeNull();
  });
  it("down, up and same, in cents", () => {
    expect(priceSince(200, 180)).toEqual({ dir: "down", amount: 20, pct: 10 });
    expect(priceSince(100, 112.5)).toEqual({ dir: "up", amount: 12.5, pct: 12.5 });
    expect(priceSince(19.99, 19.99)).toEqual({ dir: "same", amount: 0, pct: 0 });
    expect(priceSince(0.1 + 0.2, 0.3)).toEqual({ dir: "same", amount: 0, pct: 0 });
  });
  it("a tiny change never shows 0 %", () => {
    expect(priceSince(5000, 4999.99)).toEqual({ dir: "down", amount: 0.01, pct: 0.1 });
  });
});
