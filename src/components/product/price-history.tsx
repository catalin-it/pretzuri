"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { Locale } from "@/i18n/routing";
import { formatDate, formatPrice } from "@/lib/format";
import {
  type DailyPoint,
  type PeriodKey,
  PERIODS,
  changePoints,
  chartGeometry,
  seriesCsv,
  seriesCsvName,
  seriesStats,
  sliceSeries,
} from "@/lib/product/price-chart";

const W = 640;
const H = 180;

/**
 * Lowest price per day (all shops) as an inline SVG step line with a period selector, low / high / average for the
 * selected period, a text summary and an accessible data table.
 */
export function PriceHistory({ series, slug }: { series: DailyPoint[]; slug: string }) {
  const t = useTranslations("PriceHistory");
  const locale = useLocale() as Locale;
  const [period, setPeriod] = useState<PeriodKey>("3m");

  const view = useMemo(() => {
    const days = PERIODS.find((p) => p.key === period)?.days ?? null;
    const slice = sliceSeries(series, days);
    return { slice, geo: chartGeometry(slice, W, H), stats: seriesStats(slice) };
  }, [series, period]);

  if (series.length === 0) return <p className="text-muted">{t("empty")}</p>;
  const { slice, geo, stats } = view;
  const first = slice[0];
  const last = slice[slice.length - 1];
  const summary =
    geo && stats && first && last
      ? t("summary", {
          from: formatDate(first.date, locale),
          to: formatDate(last.date, locale),
          low: formatPrice(stats.low, locale),
          high: formatPrice(stats.high, locale),
          current: formatPrice(last.min, locale),
        })
      : t("empty");
  const changes = changePoints(slice);
  // Download the period shown as CSV, built in the browser from the same series (no request, no tracking).
  const download = () => {
    const url = URL.createObjectURL(new Blob([seriesCsv(slice)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = seriesCsvName(slug, slice);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <figure className="flex flex-col gap-3">
      <div role="group" aria-label={t("periodLabel")} className="flex flex-wrap gap-1">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={period === p.key}
            onClick={() => setPeriod(p.key)}
            className={
              "min-h-9 rounded-md border px-3 text-sm font-medium " +
              (period === p.key
                ? "border-accent bg-accent text-accent-contrast"
                : "border-border-subtle bg-surface hover:border-accent")
            }
          >
            <span aria-hidden="true">{t(`period.${p.key}`)}</span>
            <span className="sr-only">{t(`periodLong.${p.key}`)}</span>
          </button>
        ))}
      </div>
      {geo && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={summary}
          className="h-auto w-full rounded-lg border border-border-subtle bg-surface"
          preserveAspectRatio="none"
        >
          <line x1="8" x2={W - 8} y1="8" y2="8" stroke="currentColor" strokeOpacity="0.15" />
          <line x1="8" x2={W - 8} y1={H - 8} y2={H - 8} stroke="currentColor" strokeOpacity="0.15" />
          <path d={geo.path} fill="none" stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          <circle
            cx={geo.points[geo.points.length - 1].x}
            cy={geo.points[geo.points.length - 1].y}
            r="4"
            fill="var(--accent)"
          />
        </svg>
      )}
      {stats && (
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div className="rounded-md border border-border-subtle p-2">
            <dt className="text-muted">{t("statLow")}</dt>
            <dd className="font-semibold">{formatPrice(stats.low, locale)}</dd>
          </div>
          <div className="rounded-md border border-border-subtle p-2">
            <dt className="text-muted">{t("statAvg")}</dt>
            <dd className="font-semibold">{formatPrice(stats.avg, locale)}</dd>
          </div>
          <div className="rounded-md border border-border-subtle p-2">
            <dt className="text-muted">{t("statHigh")}</dt>
            <dd className="font-semibold">{formatPrice(stats.high, locale)}</dd>
          </div>
        </dl>
      )}
      <figcaption className="text-sm text-muted">{t("legend")}</figcaption>
      <p className="text-sm" aria-live="polite">
        {summary}
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer underline">{t("tableToggle")}</summary>
        <table className="mt-2 w-full max-w-md text-left">
          <caption className="sr-only">{t("tableCaption")}</caption>
          <thead>
            <tr>
              <th scope="col" className="py-1 pr-4">
                {t("date")}
              </th>
              <th scope="col" className="py-1">
                {t("lowestPrice")}
              </th>
            </tr>
          </thead>
          <tbody>
            {changes.map((p) => (
              <tr key={p.date} className="border-t border-border-subtle">
                <td className="py-1 pr-4">{formatDate(p.date, locale)}</td>
                <td className="py-1">{formatPrice(p.min, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      {slice.length > 0 ? (
        <button type="button" onClick={download} className="w-fit text-sm underline">
          {t("downloadCsv")}
        </button>
      ) : null}
    </figure>
  );
}
