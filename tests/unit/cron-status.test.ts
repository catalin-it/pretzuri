import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cronState, expectedIntervalMin, type CronJobRow } from "@/lib/admin/cron-status";

const NOW = Date.parse("2026-12-08T21:00:00Z");
const ago = (min: number) => new Date(NOW - min * 60_000).toISOString();
const row = (o: Partial<CronJobRow>): CronJobRow => ({
  jobname: "pretzuri_refresh_price_drops",
  schedule: "3,18,33,48 * * * *",
  active: true,
  last_start: ago(10),
  last_end: ago(10),
  last_status: "succeeded",
  failures_24h: 0,
  last_error_at: null,
  last_error: null,
  ...o,
});

describe("expectedIntervalMin", () => {
  it("knows our frequent jobs and daily schedules", () => {
    expect(expectedIntervalMin("pretzuri_enqueue_feeds", "*/5 * * * *")).toBe(5);
    expect(expectedIntervalMin("pretzuri_purge_views", "20 1 * * *")).toBe(1440);
    expect(expectedIntervalMin("pretzuri_new_job", "*/7 * * * *")).toBeNull();
  });
});

describe("cronState", () => {
  it("ok within twice the gap, late beyond it", () => {
    expect(cronState(row({}), NOW)).toBe("ok");
    expect(cronState(row({ last_start: ago(35) }), NOW)).toBe("ok");
    expect(cronState(row({ last_start: ago(36) }), NOW)).toBe("late");
    expect(cronState(row({ jobname: "pretzuri_purge_views", schedule: "20 1 * * *", last_start: ago(2000) }), NOW)).toBe("ok");
    expect(cronState(row({ jobname: "pretzuri_purge_views", schedule: "20 1 * * *", last_start: ago(2886) }), NOW)).toBe("late");
  });
  it("failed only when the newest run failed; earlier failures of the day are recent errors", () => {
    expect(cronState(row({ last_status: "failed" }), NOW)).toBe("failed");
    expect(cronState(row({ last_status: "failed", last_start: ago(999) }), NOW)).toBe("failed");
    expect(cronState(row({ failures_24h: 2 }), NOW)).toBe("recent_errors");
    expect(cronState(row({ failures_24h: 2, last_start: ago(999) }), NOW)).toBe("late");
  });
  it("boundary: exactly twice the gap + 5 min is not late yet", () => {
    expect(cronState(row({ last_start: ago(35) }), NOW)).toBe("ok");
    expect(cronState(row({ jobname: "pretzuri_expire_offers", schedule: "17 * * * *", last_start: ago(125) }), NOW)).toBe("ok");
    expect(cronState(row({ jobname: "pretzuri_expire_offers", schedule: "17 * * * *", last_start: ago(126) }), NOW)).toBe("late");
    expect(cronState(row({ last_status: "starting", last_end: null }), NOW)).toBe("running");
  });
  it("never ran, paused, running, unknown schedule", () => {
    expect(cronState(row({ last_start: null, last_status: null }), NOW)).toBe("never");
    expect(cronState(row({ active: false, last_status: "failed" }), NOW)).toBe("paused");
    expect(cronState(row({ last_status: "running", last_end: null }), NOW)).toBe("running");
    expect(cronState(row({ jobname: "pretzuri_new_job", schedule: "*/7 * * * *", last_start: ago(9999) }), NOW)).toBe("ok");
  });
});

describe("every scheduled job has an expected gap", () => {
  it("covers each pretzuri_* cron.schedule in the migrations", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const jobs = new Map<string, string>();
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql")).sort()) {
      for (const m of readFileSync(join(dir, f), "utf8").matchAll(/cron\.schedule\('(pretzuri_\w+)',\s*'([^']+)'/g)) {
        jobs.set(m[1], m[2]);
      }
    }
    expect(jobs.size).toBeGreaterThanOrEqual(11);
    for (const [name, schedule] of jobs) expect(expectedIntervalMin(name, schedule), `${name} ${schedule}`).not.toBeNull();
  });
});
