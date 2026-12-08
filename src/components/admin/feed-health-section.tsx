import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/admin/format";
import { feedHealth, sortByHealth, type FeedHealth, type HealthRun } from "@/lib/admin/feed-health";
import { bcp47, formatNumber } from "@/lib/format";
import { cls, Pill } from "@/components/admin/ui";
import { Sparkline } from "@/components/admin/sparkline";

export type HealthSource = {
  id: number;
  name: string;
  is_active: boolean;
  next_run_at: string | null;
  merchant: { name: string } | null;
  feed_runs: HealthRun[];
};

export function withHealth(sources: HealthSource[], now = Date.now()) {
  return sortByHealth(
    sources.map((s) => ({
      ...s,
      name: `${s.merchant?.name ?? ""} · ${s.name}`,
      health: feedHealth(s.feed_runs, { isActive: s.is_active, nextRunAt: s.next_run_at }, now),
    })),
  );
}

/** One line of signals (or "no problems") for a feed; used on /admin and on the feed's own page. */
export async function HealthFlags({ health, isActive }: { health: FeedHealth; isActive: boolean }) {
  const t = await getTranslations("Admin.health");
  if (!isActive) return <Pill tone="neutral">{t("inactive")}</Pill>;
  if (health.flags.length === 0) return <Pill tone="ok">{t("healthy")}</Pill>;
  return (
    <span className="flex flex-wrap gap-1">
      {health.flags.map((f) => (
        <Pill key={f} tone={f === "failed" || f === "late" ? "bad" : "warn"}>
          {t(`flag_${f}`)}
        </Pill>
      ))}
    </span>
  );
}

export async function FeedHealthSection({ sources, locale }: { sources: HealthSource[]; locale: Locale }) {
  const t = await getTranslations("Admin.health");
  const tr = await getTranslations("Admin.runs");
  const rows = withHealth(sources);
  const n = (v: number) => formatNumber(v, locale);
  return (
    <section aria-labelledby="health-h" className="flex flex-col gap-2">
      <h2 id="health-h" className={cls.h2}>
        {t("title")}
      </h2>
      <p className={cls.muted}>{t("hint")}</p>
      {rows.length === 0 ? (
        <p className={cls.muted}>{t("none")}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className={cls.table}>
            <thead>
              <tr>
                <th className={cls.th}>{t("feed")}</th>
                <th className={cls.th}>{t("flags")}</th>
                <th className={cls.th}>{t("last")}</th>
                <th className={cls.th}>{t("okRate")}</th>
                <th className={cls.th}>{t("trend")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-testid="feed-health">
                  <td className={cls.td}>
                    <a className="underline" href={`/${locale}/admin/feeds/${r.id}`}>
                      {r.name}
                    </a>
                  </td>
                  <td className={cls.td}>
                    <HealthFlags health={r.health} isActive={r.is_active} />
                  </td>
                  <td className={cls.td}>
                    {r.health.lastStartedAt ? (
                      <>
                        {formatDateTime(r.health.lastStartedAt, locale)}
                        {r.health.lastStatus ? <> · {tr(`status_${r.health.lastStatus as "ok"}`)}</> : null}
                      </>
                    ) : (
                      "–"
                    )}
                  </td>
                  <td className={cls.td}>
                    {r.health.okRate === null
                      ? "–"
                      : new Intl.NumberFormat(bcp47(locale), { style: "percent" }).format(r.health.okRate)}
                  </td>
                  <td className={cls.td}>
                    <span className="flex items-center gap-2">
                      <Sparkline
                        values={r.health.rowsTrend}
                        label={t("trendLabel", { count: r.health.rowsTrend.length, values: r.health.rowsTrend.map(n).join(", ") })}
                      />
                      {r.health.rowsTrend.length ? <span>{n(r.health.rowsTrend.at(-1)!)}</span> : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** PostgREST select for HealthSource (last 10 runs per source; feed URLs are never selected). */
export const HEALTH_SELECT =
  "id, name, is_active, next_run_at, merchant:merchants(name), feed_runs(status, started_at, rows_read, rows_invalid, offers_new, categories_unmapped)";
