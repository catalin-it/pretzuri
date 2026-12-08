import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { AlertRowActions } from "@/components/account/account-actions";
import { getAlertPriceSeries, getAlerts, getProfile } from "@/lib/account/queries";
import { Sparkline } from "@/components/admin/sparkline";
import { alertStatus } from "@/lib/alerts/rules";
import {
  ALERT_FILTERS,
  ALERT_SORTS,
  alertsHref,
  filterCounts,
  matchesFilter,
  parseAlertFilter,
  parseAlertSort,
  sortAlerts,
} from "@/lib/alerts/list";
import { requireUser } from "@/lib/auth/session";
import { formatDate, formatPrice } from "@/lib/format";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    alert?: string;
    stare?: string | string[];
    ordine?: string | string[];
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Alerts" });
  return { title: t("title") };
}

export default async function AlertsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireUser(locale, "/cont/alerte");
  const { alert: highlight, stare, ordine } = await searchParams;
  const filter = parseAlertFilter(stare);
  const sort = parseAlertSort(ordine);
  const [t, alerts, profile, series] = await Promise.all([
    getTranslations("Alerts"),
    getAlerts(),
    getProfile(),
    getAlertPriceSeries(),
  ]);
  const loc = locale as Locale;
  const counts = filterCounts(alerts);
  const shown = sortAlerts(
    alerts.filter((a) => matchesFilter(a, filter)),
    sort,
  );
  const pill = (on: boolean) =>
    `rounded-full border px-3 py-1 ${on ? "border-accent bg-accent/10 font-semibold" : "border-border-subtle hover:underline"}`;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="max-w-prose text-sm text-muted">{t("intro")}</p>
      {profile && !profile.email_alerts ? (
        <p className="text-sm" role="status">
          {t("emailOff")}{" "}
          <Link href="/cont" className="underline">
            {t("emailOffLink")}
          </Link>
        </p>
      ) : null}
      {alerts.length === 0 ? (
        <p className="text-muted">{t("empty")}</p>
      ) : (
        <>
          <nav
            aria-label={t("filterLabel")}
            className="flex flex-wrap gap-2 text-sm"
            data-testid="alert-filters"
          >
            {ALERT_FILTERS.map((f) => (
              <Link
                key={f}
                href={alertsHref(f, sort)}
                aria-current={f === filter ? "page" : undefined}
                className={pill(f === filter)}
              >
                {t(`filter_${f}`, { count: counts[f] })}
              </Link>
            ))}
          </nav>
          <nav
            aria-label={t("sortLabel")}
            className="flex flex-wrap gap-2 text-sm"
            data-testid="alert-sorts"
          >
            {ALERT_SORTS.map((o) => (
              <Link
                key={o}
                href={alertsHref(filter, o)}
                aria-current={o === sort ? "page" : undefined}
                className={pill(o === sort)}
              >
                {t(`sort_${o}`)}
              </Link>
            ))}
          </nav>
          {shown.length === 0 ? (
            <p className="text-muted">{t("filterEmpty")}</p>
          ) : null}
          <ul className="flex flex-col gap-3" data-testid="alert-list">
            {shown.map((a) => {
              const current =
                a.product.min_price === null
                  ? null
                  : Number(a.product.min_price);
              const status = alertStatus(
                {
                  kind: a.kind,
                  isActive: a.is_active,
                  targetPrice: a.target_price,
                  lastNotifiedAt: a.last_notified_at,
                  lastNotifiedPrice: a.last_notified_price,
                },
                current,
              );
              const channels = [
                a.notify_email ? t("channelEmail") : null,
                a.notify_push ? t("channelPush") : null,
              ]
                .filter(Boolean)
                .join(", ");
              return (
                <li
                  key={a.id}
                  id={`alert-${a.id}`}
                  className={`flex flex-col gap-2 rounded-xl border p-4 ${String(a.id) === highlight ? "border-accent" : "border-border-subtle"}`}
                >
                  <Link
                    href={`/p/${a.product.slug}`}
                    className="font-semibold hover:underline"
                  >
                    {a.product.title}
                  </Link>
                  <p className="text-sm">
                    {a.kind === "stock"
                      ? t("targetStock")
                      : a.kind === "drop"
                        ? t("targetDrop", {
                            price: formatPrice(
                              a.ref_price ?? a.target_price,
                              loc,
                            ),
                          })
                        : t("target", {
                            price: formatPrice(a.target_price, loc),
                          })}
                    {current !== null
                      ? ` · ${t("current", { price: formatPrice(current, loc) })}`
                      : ""}
                  </p>
                  <p className="text-sm text-muted">
                    {t(`status_${status}`)} · {channels}
                    {a.last_notified_at
                      ? ` · ${t("lastNotified", { date: formatDate(a.last_notified_at, loc) })}`
                      : ""}
                  </p>
                  {(() => {
                    const s = series.get(a.product.id);
                    return s && s.values.length >= 2 ? (
                      <div className="flex items-center gap-2 text-xs text-muted" data-testid="alert-spark">
                        <Sparkline
                          values={s.values}
                          label={t("sparkLabel", { low: formatPrice(s.low, loc), high: formatPrice(s.high, loc) })}
                        />
                        <span aria-hidden="true">{t("sparkText", { low: formatPrice(s.low, loc), high: formatPrice(s.high, loc) })}</span>
                      </div>
                    ) : null;
                  })()}
                  <AlertRowActions
                    alertId={a.id}
                    active={a.is_active}
                    title={a.product.title}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
