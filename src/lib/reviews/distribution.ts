// Rating distribution of a shop's approved reviews (merchant page). counts[i] = reviews with (5 - i) stars.

export type DistributionRow = { stars: number; count: number; pct: number };

/** Rows 5..1 with whole-number percentages of the total (0 when there are no reviews). */
export function distributionRows(counts: readonly number[]): { total: number; rows: DistributionRow[] } {
  const c = [5, 4, 3, 2, 1].map((_, i) => Math.max(0, Math.trunc(Number(counts[i] ?? 0)) || 0));
  const total = c.reduce((a, b) => a + b, 0);
  return {
    total,
    rows: c.map((count, i) => ({ stars: 5 - i, count, pct: total ? Math.round((count / total) * 100) : 0 })),
  };
}
