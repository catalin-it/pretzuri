import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/admin/guard";
import { formatNumber, formatPrice } from "@/lib/format";
import { cls, Stat, type SearchParams } from "@/components/admin/ui";

type Props = { params: Promise<{ locale: string }>; searchParams: SearchParams };

const ISSUES = ["no_image", "no_category", "no_brand", "no_code"] as const;
type Issue = (typeof ISSUES)[number];
/** Field on the admin product page to jump to; image and codes come from the feeds (no field to edit). */
const FIELD: Partial<Record<Issue, string>> = { no_category: "#categorie", no_brand: "#brand" };

/** Catalog gaps that hurt visitors or matching (admin_quality_*, migration 0055). Read-only; fixes happen elsewhere. */
export default async function AdminQuality({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const { supabase } = await requireAdmin(locale);
  const loc = locale as Locale;
  const t = await getTranslations("Admin.quality");
  const raw = Array.isArray(sp.problema) ? sp.problema[0] : sp.problema;
  const issue = (ISSUES as readonly string[]).includes(raw ?? "") ? (raw as Issue) : null;

  const [counts, shipping, items] = await Promise.all([
    supabase.rpc("admin_quality_counts"),
    supabase.rpc("admin_quality_shipping"),
    issue ? supabase.rpc("admin_quality_products", { p_issue: issue, p_limit: 100 }) : Promise.resolve(null),
  ]);
  for (const r of [counts, shipping, items]) if (r?.error) throw new Error(`admin_quality: ${r.error.message}`);
  const n = (k: string) => Number(counts.data?.find((c) => c.issue === k)?.n ?? 0);
  const base = `/${locale}/admin/quality`;

  return (
    <section className="flex flex-col gap-4">
      <h1 className={cls.h1}>{t("title")}</h1>
      <p className={cls.muted}>{t("intro", { count: n("listed") })}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="quality-counts">
        {ISSUES.map((k) => (
          <Stat key={k} label={t(`issue_${k}`)} value={formatNumber(n(k), loc)} href={`${base}?problema=${k}`} />
        ))}
      </div>

      {issue ? (
        <div className={cls.card} data-testid="quality-items">
          <h2 className={cls.h2}>{t(`issue_${issue}`)}</h2>
          <p className={cls.muted}>{t(`hint_${issue}`)}</p>
          {(items?.data ?? []).length === 0 ? (
            <p className={cls.muted}>{t("noneIssue")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className={cls.table}>
                <thead>
                  <tr>
                    <th scope="col" className={cls.th}>{t("product")}</th>
                    <th scope="col" className={`${cls.th} text-right`}>{t("offers")}</th>
                    <th scope="col" className={`${cls.th} text-right`}>{t("price")}</th>
                  </tr>
                </thead>
                <tbody>
                  {(items?.data ?? []).map((p) => (
                    <tr key={p.id}>
                      <th scope="row" className={`${cls.td} font-medium`}>
                        <a href={`/${locale}/admin/products/${p.id}${FIELD[issue] ?? ""}`} className="underline">
                          {p.title}
                        </a>
                      </th>
                      <td className={`${cls.td} text-right`}>{formatNumber(p.offer_count, loc)}</td>
                      <td className={`${cls.td} text-right`}>{p.min_price === null ? "–" : formatPrice(Number(p.min_price), loc)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className={cls.muted}>{t("limitNote")}</p>
        </div>
      ) : null}

      <div className={cls.card}>
        <h2 className={cls.h2}>{t("shippingTitle")}</h2>
        <p className={cls.muted}>{t("shippingHint")}</p>
        {(shipping.data ?? []).length === 0 ? (
          <p className={cls.muted}>{t("noneShipping")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={cls.table} data-testid="quality-shipping">
              <thead>
                <tr>
                  <th scope="col" className={cls.th}>{t("shop")}</th>
                  <th scope="col" className={`${cls.th} text-right`}>{t("missing")}</th>
                  <th scope="col" className={`${cls.th} text-right`}>{t("activeOffers")}</th>
                </tr>
              </thead>
              <tbody>
                {(shipping.data ?? []).map((m) => (
                  <tr key={m.merchant_id}>
                    <th scope="row" className={`${cls.td} font-medium`}>
                      <a href={`/${locale}/admin/merchants/${m.merchant_id}`} className="underline">
                        {m.merchant_name}
                      </a>
                    </th>
                    <td className={`${cls.td} text-right`}>{formatNumber(Number(m.missing), loc)}</td>
                    <td className={`${cls.td} text-right`}>{formatNumber(Number(m.total), loc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
