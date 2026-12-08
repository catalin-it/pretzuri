// Delivery time as feeds send it (FEED-FORMAT: working days, e.g. "1-3"). Pure, unit-tested.

/** "1-3", "2 – 4", "1" -> { days: "1-3", max: 3 }; anything else (free text such as "24h") -> null. */
export function parseDayRange(raw: string | null | undefined): { days: string; max: number } | null {
  const m = (raw ?? "").trim().match(/^(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?$/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] === undefined ? a : Number(m[2]);
  if (b < a) return null;
  return { days: a === b ? String(a) : `${a}-${b}`, max: b };
}
