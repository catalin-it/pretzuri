import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/admin/guard";
import { bucharestToday, summarizeClicks, type ClickRow } from "@/lib/admin/click-stats";
import { formatDate, formatNumber } from "@/lib/format";
import { cls, Stat, type SearchParams } from "@/components/admin/ui";
import { Sparkline } from "@/components/admin/sparkline";

type Props = { params: Promise<{ locale: string }>; searchParams: SearchParams };

const PERIODS = [7, 30, 90] as const;

/** Outbound clicks (/go) per shop per day: counts only, for affiliate reconciliation (admin_click_stats, 0052). */
export default async function AdminClicks({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const { supabase } = await requireAdmin(locale);
  const loc = locale as Locale;
  const t = await getTranslations("Admin.clicks");
  const raw = Number(Array.isArray(sp.zile) ? sp.zile[0] : sp.zile);
  const days = (PERIODS as readonly number[]).includes(raw) ? raw : 30;
  const { data, error } = await supabase.rpc("admin_click_stats", { p_days: days });
  if (error) throw new Error(`admin_click_stats: ${error.message}`);
  const today = bucharestToday();
  const s = summarizeClicks((data ?? []) as ClickRow[], today, days);
  const pct = (v: number) => `${formatNumber(Math.round(v * 1000) / 10, loc)} %`;

  return (
    <section className="flex flex-col gap-4">
      <h1 className={cls.h1}>{t("title")}</h1>
      <p className={cls.muted}>{t("intro")}</p>
      <nav aria-label={t("period")} className="flex flex-wrap gap-2 text-sm">
        {PERIODS.map((p) => (
          <a
            key={p}
            href={`/${locale}/admin/clicks${p === 30 ? "" : `?zile=${p}`}`}
            aria-current={p === days ? "page" : undefined}
            className={p === days ? `${cls.btn}` : `${cls.btnSecondary}`}
          >
            {t("days", { count: p })}
          </a>
        ))}
      </nav>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={t("total")} value={formatNumber(s.total, loc)} />
        <Stat label={t("bots")} value={formatNumber(s.botTotal, loc)} />
        <Stat label={t("shops")} value={formatNumber(s.shops.length, loc)} />
      </div>
      <div className={cls.card}>
        <h2 className={cls.h2}>{t("perDay")}</h2>
        <Sparkline
          values={s.perDay}
          width={320}
          height={40}
          label={t("perDayLabel", { from: formatDate(s.days[0], loc), to: formatDate(s.days[s.days.length - 1], loc), values: s.perDay.join(", ") })}
        />
      </div>
      {s.shops.length === 0 ? (
        <p className={cls.muted}>{t("none")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={cls.table} data-testid="click-stats">
            <thead>
              <tr>
                <th scope="col" className={cls.th}>{t("shop")}</th>
                <th scope="col" className={`${cls.th} text-right`}>{t("clicks")}</th>
                <th scope="col" className={`${cls.th} text-right`}>{t("share")}</th>
                <th scope="col" className={`${cls.th} text-right`}>{t("botsCol")}</th>
                <th scope="col" className={cls.th}>{t("trend")}</th>
              </tr>
            </thead>
            <tbody>
              {s.shops.map((m) => (
                <tr key={m.merchantId}>
                  <th scope="row" className={`${cls.td} font-medium`}>
                    <a href={`/${locale}/admin/merchants/${m.merchantId}`} className="underline">
                      {m.name}
                    </a>
                  </th>
                  <td className={`${cls.td} text-right`}>{formatNumber(m.clicks, loc)}</td>
                  <td className={`${cls.td} text-right`}>{pct(m.share)}</td>
                  <td className={`${cls.td} text-right`}>{formatNumber(m.botClicks, loc)}</td>
                  <td className={cls.td}>
                    <Sparkline values={m.series} label={t("trendLabel", { shop: m.name, values: m.series.join(", ") })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={cls.muted}>{t("note")}</p>
    </section>
  );
}
