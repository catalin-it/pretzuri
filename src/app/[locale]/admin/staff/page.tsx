import { getTranslations } from "next-intl/server";
import type { Locale } from "@/i18n/routing";
import { requireAdmin } from "@/lib/admin/guard";
import { setStaffRole } from "@/lib/admin/actions";
import { formatDateTime } from "@/lib/admin/format";
import { cls, Flash, FormContext, Pill, type SearchParams } from "@/components/admin/ui";

type Props = { params: Promise<{ locale: string }>; searchParams: SearchParams };

/**
 * Staff management (admins only): list, add by e-mail, change role, remove. Every change needs a reason and is logged;
 * the DB refuses changes to yourself and removing the last admin (admin_set_staff_role, migration 0037).
 */
export default async function AdminStaff({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const { supabase, user } = await requireAdmin(locale);
  const loc = locale as Locale;
  const t = await getTranslations("Admin.staff");
  const [staffRes, logRes] = await Promise.all([supabase.rpc("admin_list_staff"), supabase.rpc("admin_staff_log", { p_limit: 30 })]);
  if (staffRes.error) throw new Error(`admin_list_staff: ${staffRes.error.message}`);
  const back = `/${locale}/admin/staff`;
  const roleLabel = (r: string | null) => (r === "admin" ? t("role_admin") : r === "moderator" ? t("role_moderator") : t("role_none"));

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className={cls.h1}>{t("title")}</h1>
        <p className={cls.muted}>{t("intro")}</p>
      </div>
      <Flash ok={sp.ok} err={sp.err} />

      <div className="relative overflow-x-auto">
        <table className={cls.table}>
          <caption className="sr-only">{t("title")}</caption>
          <thead>
            <tr>
              <th className={cls.th}>{t("email")}</th>
              <th className={cls.th}>{t("role")}</th>
              <th className={cls.th}>{t("mfa")}</th>
              <th className={cls.th}>{t("since")}</th>
              <th className={cls.th}>{t("change")}</th>
            </tr>
          </thead>
          <tbody>
            {staffRes.data.map((s) => (
              <tr key={s.user_id}>
                <td className={cls.td}>
                  {s.email}
                  {s.user_id === user.id ? <span className="ml-1 text-muted">({t("you")})</span> : null}
                </td>
                <td className={cls.td}>
                  <Pill tone={s.role === "admin" ? "warn" : "neutral"}>{roleLabel(s.role)}</Pill>
                </td>
                <td className={cls.td}>{s.has_mfa ? <Pill tone="ok">{t("mfaOn")}</Pill> : <Pill tone="bad">{t("mfaOff")}</Pill>}</td>
                <td className={cls.td}>
                  {formatDateTime(s.granted_at, loc)}
                  {s.granted_by_email ? <span className="block text-xs text-muted">{t("by", { email: s.granted_by_email })}</span> : null}
                </td>
                <td className={cls.td}>
                  {s.user_id === user.id ? (
                    <span className={cls.muted}>{t("notYourself")}</span>
                  ) : (
                    <form action={setStaffRole} className="flex flex-wrap items-end gap-2">
                      <FormContext locale={locale} back={back} />
                      <input type="hidden" name="email" value={s.email ?? ""} />
                      <label className={cls.label}>
                        <span className="sr-only">{t("role")}</span>
                        <select name="role" defaultValue={s.role ?? "none"} className={cls.input}>
                          <option value="admin">{t("role_admin")}</option>
                          <option value="moderator">{t("role_moderator")}</option>
                          <option value="none">{t("remove")}</option>
                        </select>
                      </label>
                      <label className={cls.label}>
                        <span className="sr-only">{t("reason")}</span>
                        <input name="reason" required minLength={5} maxLength={500} placeholder={t("reason")} className={cls.input} />
                      </label>
                      <button type="submit" className={cls.btnSecondary}>
                        {t("apply")}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form action={setStaffRole} className={`${cls.card} flex max-w-xl flex-col gap-3`}>
        <h2 className={cls.h2}>{t("addTitle")}</h2>
        <p className={cls.muted}>{t("addIntro")}</p>
        <FormContext locale={locale} back={back} />
        <label className={cls.label}>
          {t("email")}
          <input name="email" type="email" required maxLength={254} className={cls.input} />
        </label>
        <label className={cls.label}>
          {t("role")}
          <select name="role" defaultValue="moderator" className={cls.input}>
            <option value="moderator">{t("role_moderator")}</option>
            <option value="admin">{t("role_admin")}</option>
          </select>
        </label>
        <label className={cls.label}>
          {t("reason")}
          <input name="reason" required minLength={5} maxLength={500} className={cls.input} />
        </label>
        <button type="submit" className={`${cls.btn} self-start`}>
          {t("add")}
        </button>
      </form>

      <section aria-labelledby="staff-log-h" className="flex flex-col gap-2">
        <h2 id="staff-log-h" className={cls.h2}>
          {t("logTitle")}
        </h2>
        {logRes.data?.length ? (
          <div className="relative overflow-x-auto">
            <table className={cls.table}>
              <thead>
                <tr>
                  <th className={cls.th}>{t("when")}</th>
                  <th className={cls.th}>{t("who")}</th>
                  <th className={cls.th}>{t("email")}</th>
                  <th className={cls.th}>{t("roleChange")}</th>
                  <th className={cls.th}>{t("reason")}</th>
                </tr>
              </thead>
              <tbody>
                {logRes.data.map((l, i) => (
                  <tr key={i}>
                    <td className={cls.td}>{formatDateTime(l.created_at, loc)}</td>
                    <td className={cls.td}>{l.actor_email ?? "—"}</td>
                    <td className={cls.td}>{l.target_email ?? "—"}</td>
                    <td className={cls.td}>
                      {roleLabel(l.from_role)} → {roleLabel(l.to_role)}
                    </td>
                    <td className={cls.td}>{l.reason ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={cls.muted}>{t("logEmpty")}</p>
        )}
      </section>
    </section>
  );
}
