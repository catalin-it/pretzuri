// Groups alert_price_series rows (migration 0062) into one ordered value list per product, for the sparklines on the
// account alerts page.

export type SeriesRow = { product_id: number; day: string; min_price: number | string };

export type AlertSeries = { values: number[]; low: number; high: number };

export function groupAlertSeries(rows: SeriesRow[]): Map<number, AlertSeries> {
  const byProduct = new Map<number, { day: string; v: number }[]>();
  for (const r of rows) {
    const v = Number(r.min_price);
    if (!Number.isFinite(v)) continue;
    const list = byProduct.get(Number(r.product_id)) ?? [];
    list.push({ day: r.day, v });
    byProduct.set(Number(r.product_id), list);
  }
  const out = new Map<number, AlertSeries>();
  for (const [id, list] of byProduct) {
    list.sort((a, b) => a.day.localeCompare(b.day));
    const values = list.map((e) => e.v);
    out.set(id, { values, low: Math.min(...values), high: Math.max(...values) });
  }
  return out;
}
