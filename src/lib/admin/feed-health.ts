// Feed health from the last runs of one source (pure, unit-tested). Shown on /admin and /admin/feeds/[id].
// Thresholds are operational hints for the admin, not business rules.

export type HealthRun = {
  status: string;
  started_at: string;
  rows_read: number;
  rows_invalid: number;
  offers_new: number;
  categories_unmapped: number;
};

export type HealthFlag = "failed" | "late" | "never" | "drop" | "invalid" | "unmapped";
export type HealthTone = "ok" | "warn" | "bad";

export type FeedHealth = {
  flags: HealthFlag[];
  tone: HealthTone;
  /** Share of finished runs that did not fail (0..1), null without finished runs. */
  okRate: number | null;
  /** rows_read of runs that parsed the feed (ok/partial), oldest first. */
  rowsTrend: number[];
  lastStatus: string | null;
  lastStartedAt: string | null;
};

/** A run that read the file (not_modified and failed runs carry no row counts). */
const parsed = (r: HealthRun) => r.status === "ok" || r.status === "partial";

/** The newest parsed run reads less than this share of the median of the previous ones: "drop". */
export const DROP_RATIO = 0.7;
/** Ignore drops on tiny feeds (median rows below this). */
export const DROP_MIN_ROWS = 50;
/** Invalid rows above this share of rows read: "invalid". */
export const INVALID_RATIO = 0.1;
/** An active feed whose next run is this late: "late" (the worker is probably down). */
export const LATE_MS = 60 * 60_000;
/** A run still "running" after this long is stuck (crashed worker): it no longer hides "late". */
export const STUCK_MS = 2 * 60 * 60_000;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * `runs`: newest first (as queried). `source`: whether the feed is active and when its next run is due.
 */
export function feedHealth(
  runs: HealthRun[],
  source: { isActive: boolean; nextRunAt: string | null },
  now: number = Date.now(),
): FeedHealth {
  const finished = runs.filter((r) => r.status !== "running");
  const data = finished.filter(parsed);
  const last = finished[0] ?? null;
  const flags: HealthFlag[] = [];

  if (last?.status === "failed") flags.push("failed");
  const due = source.nextRunAt ? Date.parse(source.nextRunAt) : NaN;
  const running = runs[0]?.status === "running" && now - Date.parse(runs[0].started_at) < STUCK_MS;
  const stuck = runs[0]?.status === "running" && !running;
  if (source.isActive && !running && (stuck || (Number.isFinite(due) && now - due > LATE_MS))) flags.push("late");
  if (source.isActive && runs.length === 0) flags.push("never");

  const newest = data[0];
  if (newest) {
    const prev = data.slice(1, 6).map((r) => r.rows_read);
    if (prev.length >= 2) {
      const med = median(prev);
      if (med >= DROP_MIN_ROWS && newest.rows_read < DROP_RATIO * med) flags.push("drop");
    }
    if (newest.rows_read > 0 && newest.rows_invalid / newest.rows_read > INVALID_RATIO) flags.push("invalid");
    if (newest.categories_unmapped > 0) flags.push("unmapped");
  }

  const tone: HealthTone = flags.some((f) => f === "failed" || f === "late")
    ? "bad"
    : flags.length
      ? "warn"
      : "ok";
  return {
    flags,
    tone,
    okRate: finished.length ? finished.filter((r) => r.status !== "failed").length / finished.length : null,
    rowsTrend: data.map((r) => r.rows_read).reverse(),
    lastStatus: last?.status ?? (running ? "running" : null),
    lastStartedAt: runs[0]?.started_at ?? null,
  };
}

const TONE_ORDER: Record<HealthTone, number> = { bad: 0, warn: 1, ok: 2 };

/** Problems first, then by name. */
export function sortByHealth<T extends { name: string; health: FeedHealth }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => TONE_ORDER[a.health.tone] - TONE_ORDER[b.health.tone] || a.name.localeCompare(b.name));
}

/** SVG polyline points for a sparkline in a w x h box (a flat line for a single value or all-equal values). */
export function sparkPoints(values: number[], w: number, h: number, pad = 2): string {
  if (values.length === 0) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const step = values.length > 1 ? (w - 2 * pad) / (values.length - 1) : 0;
  return values
    .map((v, i) => {
      const x = values.length > 1 ? pad + i * step : w / 2;
      const y = span === 0 ? h / 2 : h - pad - ((v - min) / span) * (h - 2 * pad);
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
    })
    .join(" ");
}
