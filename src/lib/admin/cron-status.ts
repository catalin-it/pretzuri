// Scheduled jobs on the admin dashboard (admin_cron_status, migrations 0069-0071). Pure: the state of one job from
// its newest run, so the rules are unit-tested. The expected gap comes from cron_expected_gap_min() in SQL, which
// check_job_health() (operator emails) uses too.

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
  /** Longest normal gap between two runs in minutes; null = not checked for lateness. */
  expected_gap_min: number | null;
};

export type CronState = "ok" | "failed" | "recent_errors" | "late" | "running" | "never" | "paused";

/**
 * failed: the newest run failed;
 * late: no run started within twice the expected gap (+5 min) - the job or pg_cron has stopped;
 * running: the newest run has not ended yet (and is not late);
 * recent_errors: the newest run is fine but a run failed in the last 24 hours.
 * Same "failed" / "late" rules as job_health_flags() in migration 0071.
 */
export function cronState(row: CronJobRow, now = Date.now()): CronState {
  if (!row.active) return "paused";
  if (row.last_status === "failed") return "failed";
  if (!row.last_start) return "never";
  const gap = row.expected_gap_min;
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
