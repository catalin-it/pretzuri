import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/admin/guard";
import { handleContact } from "@/lib/admin/actions";
import { formatDateTime } from "@/lib/admin/format";
import { cls, Flash, FormContext, Pill, type SearchParams } from "@/components/admin/ui";

type Props = { params: Promise<{ locale: string }>; searchParams: SearchParams };
const LIMIT = 50;

/**
 * Contact form requests (migration 0034). The operator answers by email from their own mailbox, then marks the
 * request answered/rejected here; handled requests are purged 12 months later.
 */
export default async function AdminContact({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const { supabase } = await requireAdmin(locale);
  const loc = locale as Locale;
  const t = await getTranslations("Admin.contact");
  const tc = await getTranslations("Contact");
  const back = `/${locale}/admin/contact`;

  const [openRes, doneRes] = await Promise.all([
    supabase
      .from("contact_requests")
      .select("id, created_at, category, name, email, reason, url, locale", { count: "exact" })
      .eq("status", "new")
      .order("created_at")
      .limit(LIMIT),
    supabase
      .from("contact_requests")
      .select("id, created_at, category, email, status, handled_at, note")
      .neq("status", "new")
      .order("handled_at", { ascending: false })
      .limit(20),
  ]);
  if (openRes.error) throw new Error(`contact_requests: ${openRes.error.message}`);
  if (doneRes.error) throw new Error(`contact_requests: ${doneRes.error.message}`);

  return (
    <section className="flex flex-col gap-6">
      <h1 className={cls.h1}>{t("title")}</h1>
      <Flash ok={sp.ok} err={sp.err} />
      <p className={cls.muted}>{t("intro")}</p>

      <section aria-labelledby="open-h" className="flex flex-col gap-3">
        <h2 id="open-h" className={cls.h2}>
          {t("open", { count: openRes.count ?? 0 })}
        </h2>
        {openRes.data.length === 0 ? <p className={cls.muted}>{t("none")}</p> : null}
        {openRes.data.map((r) => (
          <article key={r.id} className={`${cls.card} flex flex-col gap-3`}>
            <header className="flex flex-wrap items-center gap-2">
              <Pill tone={r.category === "operator_data" || r.category === "authority" ? "warn" : "neutral"}>
                {tc(`cat_${r.category as "other"}`)}
              </Pill>
              <span className="font-semibold">{r.name}</span>
              <a href={`mailto:${r.email}`} className="underline">
                {r.email}
              </a>
              <span className={cls.muted}>
                {formatDateTime(r.created_at, loc)} · {r.locale}
              </span>
            </header>
            <p className="whitespace-pre-wrap text-sm">
              <span className="font-semibold">{t("reason")}</span> {r.reason}
            </p>
            {r.url ? (
              <p className="break-all text-sm">
                <span className="font-semibold">URL:</span> {r.url}
              </p>
            ) : null}
            <form action={handleContact} className="flex flex-col gap-2">
              <FormContext locale={locale} back={back} />
              <input type="hidden" name="request_id" value={r.id} />
              <label className={cls.label}>
                {t("note")}
                <textarea name="note" maxLength={2000} rows={2} className={cls.input} />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="submit" name="status" value="answered" className={cls.btn}>
                  {t("answered")}
                </button>
                <button type="submit" name="status" value="rejected" className={cls.btnDanger}>
                  {t("rejected")}
                </button>
              </div>
            </form>
          </article>
        ))}
      </section>

      <section aria-labelledby="done-h" className="flex flex-col gap-2">
        <h2 id="done-h" className={cls.h2}>
          {t("done")}
        </h2>
        <ul className="flex flex-col gap-1 text-sm">
          {doneRes.data.map((r) => (
            <li key={r.id}>
              <Pill tone={r.status === "answered" ? "ok" : "bad"}>{t(r.status as "answered")}</Pill>{" "}
              {tc(`cat_${r.category as "other"}`)} · {r.email} · {r.handled_at ? formatDateTime(r.handled_at, loc) : ""}
              {r.note ? <span className={cls.muted}> · {r.note}</span> : null}
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
