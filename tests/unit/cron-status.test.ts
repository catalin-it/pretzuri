import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cronState, type CronJobRow } from "@/lib/admin/cron-status";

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
  expected_gap_min: 15,
  ...o,
});

describe("cronState", () => {
  it("ok within twice the gap, late beyond it", () => {
    expect(cronState(row({}), NOW)).toBe("ok");
    expect(cronState(row({ last_start: ago(36) }), NOW)).toBe("late");
    expect(cronState(row({ expected_gap_min: 1440, last_start: ago(2000) }), NOW)).toBe("ok");
    expect(cronState(row({ expected_gap_min: 1440, last_start: ago(2886) }), NOW)).toBe("late");
  });
  it("failed only when the newest run failed; earlier failures of the day are recent errors", () => {
    expect(cronState(row({ last_status: "failed" }), NOW)).toBe("failed");
    expect(cronState(row({ last_status: "failed", last_start: ago(999) }), NOW)).toBe("failed");
    expect(cronState(row({ failures_24h: 2 }), NOW)).toBe("recent_errors");
    expect(cronState(row({ failures_24h: 2, last_start: ago(999) }), NOW)).toBe("late");
  });
  it("boundary: exactly twice the gap + 5 min is not late yet", () => {
    expect(cronState(row({ last_start: ago(35) }), NOW)).toBe("ok");
    expect(cronState(row({ expected_gap_min: 60, last_start: ago(125) }), NOW)).toBe("ok");
    expect(cronState(row({ expected_gap_min: 60, last_start: ago(126) }), NOW)).toBe("late");
    expect(cronState(row({ last_status: "starting", last_end: null }), NOW)).toBe("running");
  });
  it("never ran, paused, running, no expected gap", () => {
    expect(cronState(row({ last_start: null, last_status: null }), NOW)).toBe("never");
    expect(cronState(row({ active: false, last_status: "failed" }), NOW)).toBe("paused");
    expect(cronState(row({ last_status: "running", last_end: null }), NOW)).toBe("running");
    expect(cronState(row({ expected_gap_min: null, last_start: ago(9999) }), NOW)).toBe("ok");
  });
});

describe("every scheduled job has an expected gap in cron_expected_gap_min()", () => {
  it("covers each pretzuri_* cron.schedule in the migrations (frequent jobs by name, the rest daily)", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const files = readdirSync(dir).filter((n) => n.endsWith(".sql")).sort();
    const jobs = new Map<string, string>();
    let gapFn = "";
    for (const f of files) {
      const sql = readFileSync(join(dir, f), "utf8");
      for (const m of sql.matchAll(/cron\.schedule\('(pretzuri_\w+)',\s*'([^']+)'/g)) jobs.set(m[1], m[2]);
      const def = sql.match(/function public\.cron_expected_gap_min[\s\S]*?\$\$;/);
      if (def) gapFn = def[0];
    }
    expect(gapFn).not.toBe("");
    expect(jobs.size).toBeGreaterThanOrEqual(12);
    const daily = /^\d{1,2} \d{1,2} \* \* \*$/;
    for (const [name, schedule] of jobs) {
      expect(daily.test(schedule) || gapFn.includes(`'${name}'`), `${name} ${schedule}`).toBe(true);
    }
  });
});
