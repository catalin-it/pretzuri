// <input type="datetime-local"> values are wall-clock times in Romania (Europe/Bucharest), whatever the server's
// time zone. Pure helpers (unit-tested), DST-aware.

const TZ = "Europe/Bucharest";
const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Offset of Bucharest from UTC (ms) at the instant `utcMs`. */
function offsetAt(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const wall = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return wall - Math.floor(utcMs / 1000) * 1000;
}

/** "2026-12-05T22:00" (Bucharest wall time) -> ISO instant, or null for empty/invalid input. */
export function bucharestLocalToIso(value: string | null | undefined): string | null {
  const m = LOCAL_RE.exec((value ?? "").trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const first = guess - offsetAt(guess);
  const utc = guess - offsetAt(first);
  return new Date(utc).toISOString();
}

/** ISO instant -> "YYYY-MM-DDTHH:mm" in Bucharest (for datetime-local defaults); "" for null. */
export function isoToBucharestLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const wall = new Date(t + offsetAt(t));
  return wall.toISOString().slice(0, 16);
}
