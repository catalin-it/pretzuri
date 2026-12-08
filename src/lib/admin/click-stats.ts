// Clicks per shop per day (admin_click_stats, migration 0052): pure shaping for /admin/clicks, unit-tested.

export type ClickRow = { merchant_id: number; merchant_name: string; day: string; clicks: number; bot_clicks: number };

export type ShopClicks = {
  merchantId: number;
  name: string;
  /** Human clicks over the period. */
  clicks: number;
  botClicks: number;
  /** Share of all human clicks (0..1); 0 when there are none. */
  share: number;
  /** Human clicks per day, oldest first, one value per day of the period (0 for days without clicks). */
  series: number[];
};

export type ClickSummary = { days: string[]; shops: ShopClicks[]; total: number; botTotal: number; perDay: number[] };

/** The last `n` calendar days ending with `today` (YYYY-MM-DD), oldest first. */
export function lastDays(today: string, n: number): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(end - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10));
}

/** Today in Europe/Bucharest as YYYY-MM-DD (the day the database groups by). */
export function bucharestToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Shops sorted by human clicks (then name); rows outside the period are ignored. */
export function summarizeClicks(rows: ClickRow[], today: string, n: number): ClickSummary {
  const days = lastDays(today, n);
  const index = new Map(days.map((d, i) => [d, i]));
  const shops = new Map<number, ShopClicks>();
  const perDay = days.map(() => 0);
  let total = 0;
  let botTotal = 0;
  for (const r of rows) {
    const i = index.get(r.day.slice(0, 10));
    if (i === undefined) continue;
    const clicks = Number(r.clicks) || 0;
    const bots = Number(r.bot_clicks) || 0;
    let s = shops.get(r.merchant_id);
    if (!s) {
      s = { merchantId: r.merchant_id, name: r.merchant_name, clicks: 0, botClicks: 0, share: 0, series: days.map(() => 0) };
      shops.set(r.merchant_id, s);
    }
    s.clicks += clicks;
    s.botClicks += bots;
    s.series[i] += clicks;
    perDay[i] += clicks;
    total += clicks;
    botTotal += bots;
  }
  const list = [...shops.values()]
    .map((s) => ({ ...s, share: total > 0 ? s.clicks / total : 0 }))
    .sort((a, b) => b.clicks - a.clicks || a.name.localeCompare(b.name, "ro"));
  return { days, shops: list, total, botTotal, perDay };
}
