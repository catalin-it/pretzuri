import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/admin/guard";
import { deleteSynonyms, saveSynonyms } from "@/lib/admin/actions";
import { formatDateTime } from "@/lib/admin/format";
import { formatDate, formatNumber } from "@/lib/format";
import { cls, Flash, FormContext, type SearchParams } from "@/components/admin/ui";

type Props = { params: Promise<{ locale: string }>; searchParams: SearchParams };

/** Search synonym groups (search_synonyms): used by the prefix matching path of search_products. */
export default async function AdminSynonyms({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const { supabase } = await requireAdmin(locale);
  const loc = locale as Locale;
  const t = await getTranslations("Admin.synonyms");
  const { data, error } = await supabase.from("search_synonyms").select("id, terms, updated_at").order("id").limit(1000);
  if (error) throw new Error(`search_synonyms: ${error.message}`);
  const misses = await supabase.rpc("admin_search_misses", { p_days: 30, p_limit: 50 });
  if (misses.error) throw new Error(`admin_search_misses: ${misses.error.message}`);
  const back = `/${locale}/admin/synonyms`;

  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <h1 className={cls.h1}>{t("title")}</h1>
      <p className={cls.muted}>{t("intro")}</p>
      <Flash ok={sp.ok} err={sp.err} />

      <form action={saveSynonyms} className={`${cls.card} flex flex-col gap-3`}>
        <h2 className={cls.h2}>{t("newGroup")}</h2>
        <FormContext locale={locale} back={back} />
        <label className={cls.label}>
          <span>{t("terms")}</span>
          <input name="terms" required maxLength={600} placeholder="frigider*, refrigerator*" className={cls.input} aria-describedby="terms-hint" />
          <span id="terms-hint" className="text-xs font-normal text-muted">
            {t("termsHint")}
          </span>
        </label>
        <button type="submit" className={`${cls.btn} self-start`}>
          {t("add")}
        </button>
      </form>

      <section aria-labelledby="misses-h" className={`${cls.card} flex flex-col gap-2`}>
        <h2 id="misses-h" className={cls.h2}>
          {t("missesTitle")}
        </h2>
        <p className={cls.muted}>{t("missesIntro")}</p>
        {misses.data.length === 0 ? (
          <p className={cls.muted}>{t("missesNone")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" data-testid="search-misses">
              <thead>
                <tr>
                  <th scope="col" className="py-1 pr-3">{t("missesQuery")}</th>
                  <th scope="col" className="py-1 pr-3 text-right">{t("missesHits")}</th>
                  <th scope="col" className="py-1 pr-3 text-right">{t("missesDays")}</th>
                  <th scope="col" className="py-1">{t("missesLast")}</th>
                </tr>
              </thead>
              <tbody>
                {misses.data.map((m) => (
                  <tr key={m.query} className="border-t border-border-subtle">
                    <td className="py-1 pr-3 font-mono [overflow-wrap:anywhere]">{m.query}</td>
                    <td className="py-1 pr-3 text-right">{formatNumber(Number(m.hits), loc)}</td>
                    <td className="py-1 pr-3 text-right">{formatNumber(Number(m.days), loc)}</td>
                    <td className="py-1">{formatDate(m.last_day, loc)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <h2 className={cls.h2}>{t("groups", { count: data.length })}</h2>
      {data.length === 0 ? (
        <p className={cls.muted}>{t("none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((g, i) => (
            <li key={g.id} className={`${cls.card} flex flex-col gap-2`} data-testid="synonym-group">
              <form action={saveSynonyms} className="flex flex-wrap items-end gap-2">
                <FormContext locale={locale} back={back} />
                <input type="hidden" name="id" value={g.id} />
                <label className={`${cls.label} min-w-60 flex-1`}>
                  <span className="sr-only">{t("groupLabel", { n: i + 1 })}</span>
                  <input name="terms" required maxLength={600} defaultValue={g.terms.join(", ")} className={`${cls.input} font-mono`} />
                </label>
                <button type="submit" className={cls.btnSecondary}>
                  {t("save")}
                </button>
              </form>
              <form action={deleteSynonyms} className="flex items-center justify-between gap-2">
                <FormContext locale={locale} back={back} />
                <input type="hidden" name="id" value={g.id} />
                <span className="text-xs text-muted">{t("updated", { date: formatDateTime(g.updated_at, loc) })}</span>
                <button type="submit" className={cls.btnDanger} aria-label={t("deleteLabel", { terms: g.terms.join(", ") })}>
                  {t("delete")}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
