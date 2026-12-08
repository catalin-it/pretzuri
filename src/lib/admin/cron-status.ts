// Scheduled jobs on the admin dashboard (admin_cron_status, migration 0069). Pure: the state of one job from its
// newest run, so the rules are unit-tested.

export type CronJobRow = {
  jobname: string;
  schedule: string;
  active: boolean;
  last_start: string | null;
  last_end: string | null;
  last_status: string | null;
  failures_24h: number;
  last_error_at: string | null;
  last_error: string | null;
};

export type CronState = "ok" | "failed" | "recent_errors" | "late" | "running" | "never" | "paused";

/**
 * Longest normal gap between two runs, per job (our own schedules). tests/unit/cron-status.test.ts checks that every
 * pretzuri_* job scheduled in the migrations has a gap here or a daily schedule.
 */
const INTERVAL_MIN: Record<string, number> = {
  pretzuri_enqueue_feeds: 5,
  pretzuri_feed_health: 15,
  pretzuri_price_alerts: 15,
  pretzuri_refresh_price_drops: 15,
  pretzuri_expire_offers: 60,
};
const DAY_MIN = 24 * 60;

/** Expected gap in minutes: listed jobs, otherwise a daily "M H * * *" schedule; null when unknown (no late check). */
export function expectedIntervalMin(jobname: string, schedule: string): number | null {
  if (jobname in INTERVAL_MIN) return INTERVAL_MIN[jobname];
  return /^\d{1,2} \d{1,2} \* \* \*$/.test(schedule.trim()) ? DAY_MIN : null;
}

/**
 * failed: the newest run failed;
 * late: no run started within twice the expected gap (+5 min) - the job or pg_cron has stopped;
 * running: the newest run has not ended yet (and is not late);
 * recent_errors: the newest run is fine but a run failed in the last 24 hours.
 */
export function cronState(row: CronJobRow, now = Date.now()): CronState {
  if (!row.active) return "paused";
  if (row.last_status === "failed") return "failed";
  if (!row.last_start) return "never";
  const gap = expectedIntervalMin(row.jobname, row.schedule);
  if (gap !== null && now - new Date(row.last_start).getTime() > (2 * gap + 5) * 60_000) return "late";
  if (row.last_status === "running" || row.last_status === "starting") return "running";
  return row.failures_24h > 0 ? "recent_errors" : "ok";
}

export const CRON_TONE: Record<CronState, "ok" | "warn" | "bad" | "neutral"> = {
  ok: "ok",
  running: "warn",
  never: "neutral",
  paused: "neutral",
  failed: "bad",
  recent_errors: "warn",
  late: "bad",
};
