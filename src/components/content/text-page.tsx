import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates } from "@/lib/seo";
import { formatDate } from "@/lib/format";
import { getLegalOperator } from "@/lib/legal/operator";
import type { Locale } from "@/i18n/routing";

type Section = { h: string; p: string[]; operator?: boolean; links?: { label: string; href: string }[] };
export type TextNamespace =
  | "RankingPage"
  | "AffiliatePage"
  | "PrivacyPage"
  | "TermsPage"
  | "CookiesPage"
  | "LegalInfoPage";

export async function textPageMetadata(locale: string, ns: TextNamespace, path: string): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: ns });
  return { title: t("title"), description: t("intro"), alternates: localeAlternates(locale, path) };
}

/** Operator identity (natural person) from the NAS-side env; placeholders until it is configured. */
async function OperatorDetails() {
  const t = await getTranslations("LegalOperator");
  const op = getLegalOperator();
  const rows: [string, string][] = [
    [t("labels.name"), op.name ?? t("missing")],
    [t("labels.status"), t("status")],
    [t("labels.address"), op.address ?? t("missing")],
    [t("labels.email"), op.email ?? t("missing")],
  ];
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="font-semibold">{label}</dt>
          <dd>
            {value === op.email && op.email ? (
              <a href={`mailto:${op.email}`} className="underline">
                {op.email}
              </a>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Text page from messages: `title`, `intro`, optional `updated` (ISO date), `sections: [{h, p: [], links?}]`.
 * Sections with `operator: true` show the operator identity.
 */
export async function TextPage({ locale, ns, draft = false }: { locale: string; ns: TextNamespace; draft?: boolean }) {
  setRequestLocale(locale);
  const [t, common] = await Promise.all([getTranslations(ns), getTranslations("Common")]);
  const sections = t.raw("sections") as Section[];
  const updated = t.has("updated") ? t("updated") : null;
  return (
    <article className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      {draft ? (
        <p role="note" className="rounded-xl border border-promoted bg-promoted-soft p-3 text-sm font-semibold">
          {common("legalDraft")}
        </p>
      ) : null}
      {updated ? (
        <p className="text-sm text-muted">{common("lastUpdated", { date: formatDate(updated, locale as Locale) })}</p>
      ) : null}
      <p className="text-lg">{t("intro")}</p>
      {sections.map((s) => (
        <section key={s.h} className="flex flex-col gap-2">
          <h2 className="text-xl font-semibold">{s.h}</h2>
          {s.p.map((para, i) => (
            <p key={i}>{para}</p>
          ))}
          {s.operator ? <OperatorDetails /> : null}
          {s.links?.length ? (
            <ul className="list-disc pl-6">
              {s.links.map((l) => (
                <li key={l.href}>
                  <a href={l.href} className="underline" target="_blank" rel="noopener noreferrer">
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </article>
  );
}
