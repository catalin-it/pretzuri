import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/admin/guard";
import { saveMaintenance } from "@/lib/admin/actions";
import { formatDateTime } from "@/lib/admin/format";
import { isoToBucharestLocal } from "@/lib/admin/time";
import { cls, Flash, FormContext, Pill, type SearchParams } from "@/components/admin/ui";

type Props = { params: Promise<{ locale: string }>; searchParams: SearchParams };

/**
 * Maintenance mode (admins only): message (ro/en), optional start and end. Public pages answer 503 with the message
 * while it is active; at the end time the site comes back by itself. Admin pages and sign-in keep working.
 */
export default async function AdminMaintenance({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const { supabase } = await requireAdmin(locale);
  const loc = locale as Locale;
  const t = await getTranslations("Admin.maintenance");
  const [rowRes, statusRes] = await Promise.all([
    supabase.from("site_maintenance").select("enabled, message_ro, message_en, starts_at, ends_at, updated_at").eq("id", 1).single(),
    supabase.rpc("maintenance_status"),
  ]);
  if (rowRes.error) throw new Error(`site_maintenance: ${rowRes.error.message}`);
  const m = rowRes.data;
  const active = statusRes.data?.[0]?.active === true;
  const back = `/${locale}/admin/maintenance`;
  const state = active ? "active" : m.enabled ? "scheduled" : "off";

  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <h1 className={cls.h1}>{t("title")}</h1>
      <p className={cls.muted}>{t("intro")}</p>
      <Flash ok={sp.ok} err={sp.err} />
      <p className="flex flex-wrap items-center gap-2 text-sm">
        {t("status")}{" "}
        <Pill tone={state === "active" ? "bad" : state === "scheduled" ? "warn" : "ok"}>{t(`state_${state}`)}</Pill>
        {m.enabled && m.starts_at ? <span>{t("from", { date: formatDateTime(m.starts_at, loc) })}</span> : null}
        {m.enabled && m.ends_at ? <span>{t("until", { date: formatDateTime(m.ends_at, loc) })}</span> : null}
      </p>
      <form action={saveMaintenance} className={`${cls.card} flex flex-col gap-4`}>
        <FormContext locale={locale} back={back} />
        <label className={cls.check}>
          <input type="checkbox" name="enabled" defaultChecked={m.enabled} />
          {t("enabled")}
        </label>
        <label className={cls.label}>
          {t("messageRo")}
          <textarea name="message_ro" rows={3} maxLength={1000} defaultValue={m.message_ro} className={cls.input} />
        </label>
        <label className={cls.label}>
          {t("messageEn")}
          <textarea name="message_en" rows={3} maxLength={1000} defaultValue={m.message_en} className={cls.input} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={cls.label}>
            {t("startsAt")}
            <input type="datetime-local" name="starts_at" defaultValue={isoToBucharestLocal(m.starts_at)} className={cls.input} />
            <span className="text-xs font-normal text-muted">{t("startsHint")}</span>
          </label>
          <label className={cls.label}>
            {t("endsAt")}
            <input type="datetime-local" name="ends_at" defaultValue={isoToBucharestLocal(m.ends_at)} className={cls.input} />
            <span className="text-xs font-normal text-muted">{t("endsHint")}</span>
          </label>
        </div>
        <p className={cls.muted}>{t("note")}</p>
        <button type="submit" className={`${cls.btn} self-start`}>
          {t("save")}
        </button>
      </form>
    </section>
  );
}
