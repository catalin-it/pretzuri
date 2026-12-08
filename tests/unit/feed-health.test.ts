import { describe, expect, it } from "vitest";
import { feedHealth, sortByHealth, sparkPoints, type HealthRun } from "@/lib/admin/feed-health";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const run = (status: string, rows = 1000, extra: Partial<HealthRun> = {}): HealthRun => ({
  status,
  started_at: "2026-12-08T11:30:00Z",
  rows_read: rows,
  rows_invalid: 0,
  offers_new: 0,
  categories_unmapped: 0,
  ...extra,
});
const active = { isActive: true, nextRunAt: "2026-12-08T13:00:00Z" };

describe("feedHealth", () => {
  it("healthy feed: no flags, trend oldest first without not_modified/failed runs", () => {
    const h = feedHealth([run("ok", 1030), run("not_modified", 0), run("ok", 1000), run("failed", 0), run("ok", 990)], active, NOW);
    expect(h.flags).toEqual([]);
    expect(h.tone).toBe("ok");
    expect(h.rowsTrend).toEqual([990, 1000, 1030]);
    expect(h.okRate).toBe(0.8);
    expect(h.lastStatus).toBe("ok");
  });

  it("last run failed is bad; an older failure is not flagged", () => {
    expect(feedHealth([run("failed", 0), run("ok")], active, NOW)).toMatchObject({ flags: ["failed"], tone: "bad" });
    expect(feedHealth([run("ok"), run("failed", 0)], active, NOW).flags).toEqual([]);
  });

  it("late only for active feeds more than an hour overdue and not running now", () => {
    const overdue = { isActive: true, nextRunAt: "2026-12-08T10:30:00Z" };
    expect(feedHealth([run("ok")], overdue, NOW)).toMatchObject({ flags: ["late"], tone: "bad" });
    expect(feedHealth([run("ok")], { ...overdue, nextRunAt: "2026-12-08T11:30:00Z" }, NOW).flags).toEqual([]);
    expect(feedHealth([run("ok")], { ...overdue, isActive: false }, NOW).flags).toEqual([]);
    expect(feedHealth([run("running"), run("ok")], overdue, NOW).flags).toEqual([]);
    // A run "running" for over 2 h is stuck: late even if the next run is not overdue.
    const stuck = run("running", 0, { started_at: "2026-12-08T09:30:00Z" });
    expect(feedHealth([stuck, run("ok")], active, NOW).flags).toEqual(["late"]);
    expect(feedHealth([stuck, run("ok")], overdue, NOW).flags).toEqual(["late"]);
  });

  it("never ran (active only)", () => {
    expect(feedHealth([], active, NOW)).toMatchObject({ flags: ["never"], tone: "warn", okRate: null, lastStatus: null });
    expect(feedHealth([], { isActive: false, nextRunAt: null }, NOW).flags).toEqual([]);
  });

  it("drop: newest parsed run under 70% of the median of up to 5 previous ones; ignored for tiny feeds", () => {
    expect(feedHealth([run("ok", 600), run("ok", 1000), run("ok", 950), run("not_modified", 0)], active, NOW).flags).toEqual(["drop"]);
    expect(feedHealth([run("ok", 700), run("ok", 1000), run("ok", 1000)], active, NOW).flags).toEqual([]);
    expect(feedHealth([run("ok", 600), run("ok", 1000)], active, NOW).flags).toEqual([]); // needs 2 previous
    expect(feedHealth([run("ok", 10), run("ok", 40), run("ok", 40)], active, NOW).flags).toEqual([]);
  });

  it("invalid rows over 10% and unmapped categories are warnings", () => {
    const h = feedHealth([run("partial", 1000, { rows_invalid: 101, categories_unmapped: 3 })], active, NOW);
    expect(h.flags).toEqual(["invalid", "unmapped"]);
    expect(h.tone).toBe("warn");
    expect(feedHealth([run("ok", 1000, { rows_invalid: 100 })], active, NOW).flags).toEqual([]);
  });
});

describe("sortByHealth and sparkPoints", () => {
  it("puts problems first, then sorts by name", () => {
    const mk = (name: string, tone: "ok" | "warn" | "bad") => ({ name, health: { tone } as ReturnType<typeof feedHealth> });
    expect(sortByHealth([mk("b", "ok"), mk("a", "ok"), mk("z", "bad"), mk("c", "warn")]).map((r) => r.name)).toEqual(["z", "c", "a", "b"]);
  });

  it("scales values into the box", () => {
    expect(sparkPoints([], 100, 20)).toBe("");
    expect(sparkPoints([5], 100, 20)).toBe("50,10");
    expect(sparkPoints([3, 3], 100, 20)).toBe("2,10 98,10");
    expect(sparkPoints([0, 10, 5], 100, 20)).toBe("2,18 50,2 98,10");
  });
});
