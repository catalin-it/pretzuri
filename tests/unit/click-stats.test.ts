import { describe, expect, it } from "vitest";
import { bucharestToday, lastDays, summarizeClicks } from "@/lib/admin/click-stats";

describe("admin click stats", () => {
  it("lastDays: oldest first, ends today, crosses month ends", () => {
    expect(lastDays("2026-12-02", 3)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(lastDays("2026-12-02", 1)).toEqual(["2026-12-02"]);
  });

  it("bucharestToday: the Romanian calendar day, not UTC", () => {
    expect(bucharestToday(new Date("2026-12-07T22:30:00Z"))).toBe("2026-12-08"); // 00:30 in Bucharest
    expect(bucharestToday(new Date("2026-07-01T20:59:00Z"))).toBe("2026-07-01"); // 23:59 (summer time)
  });

  it("per shop: totals, bots apart, share, one series value per day, sorted by clicks then name", () => {
    const s = summarizeClicks(
      [
        { merchant_id: 2, merchant_name: "Beta", day: "2026-12-07", clicks: 3, bot_clicks: 1 },
        { merchant_id: 1, merchant_name: "Alfa", day: "2026-12-06", clicks: 1, bot_clicks: 0 },
        { merchant_id: 2, merchant_name: "Beta", day: "2026-12-08", clicks: 2, bot_clicks: 0 },
        { merchant_id: 3, merchant_name: "Ăla", day: "2026-12-08", clicks: 1, bot_clicks: 5 },
        { merchant_id: 1, merchant_name: "Alfa", day: "2026-11-01", clicks: 99, bot_clicks: 0 }, // outside: ignored
      ],
      "2026-12-08",
      3,
    );
    expect(s.days).toEqual(["2026-12-06", "2026-12-07", "2026-12-08"]);
    expect(s.total).toBe(7);
    expect(s.botTotal).toBe(6);
    expect(s.perDay).toEqual([1, 3, 3]);
    expect(s.shops.map((m) => [m.name, m.clicks, m.botClicks, m.series])).toEqual([
      ["Beta", 5, 1, [0, 3, 2]],
      ["Alfa", 1, 0, [1, 0, 0]],
      ["Ăla", 1, 5, [0, 0, 1]],
    ]);
    expect(s.shops[0].share).toBeCloseTo(5 / 7);
  });

  it("no clicks: empty shops, zero share", () => {
    const s = summarizeClicks([], "2026-12-08", 7);
    expect(s.shops).toEqual([]);
    expect(s.perDay).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});
