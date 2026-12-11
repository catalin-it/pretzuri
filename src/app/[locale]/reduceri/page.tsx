import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { AutoSubmitSelect } from "@/components/listing/auto-submit-select";
import { DropCard } from "@/components/product/drop-card";
import { getCategoryTree, getPriceDrops } from "@/lib/catalog/queries";
import { categoryName } from "@/lib/catalog/names";
import { DROP_SORTS, dropsQueryString, dropsTotalPages, parseDropsParams, type DropsParams } from "@/lib/listing/drops-params";
import { pageWindow, type RawParams } from "@/lib/listing/params";
import { pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<RawParams> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ locale }, sp] = await Promise.all([params, searchParams]);
  const t = await getTranslations({ locale, namespace: "DropsPage" });
  const p = parseDropsParams(sp);
  const filtered = p.category !== null || p.sort !== "newest" || p.page > 1;
  const meta = pageMetadata({ locale, path: "/reduceri", title: t("title"), description: t("intro") });
  return {
    ...meta,
    // Only the unfiltered first page is indexed; filtered/sorted/paged variants change daily and duplicate it.
    robots: filtered ? { index: false, follow: true } : undefined,
    alternates: {
      ...meta.alternates,
      types: { "application/atom+xml": [{ url: `/${locale}/reduceri/atom.xml`, title: t("feedTitle") }] },
    },
  };
}

export default async function DropsPage({ params, searchParams }: Props) {
  const [{ locale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const loc = locale as Locale;
  const [t, tl] = await Promise.all([getTranslations("DropsPage"), getTranslations("Listing")]);
  const p = parseDropsParams(sp);
  const [tree, data] = await Promise.all([getCategoryTree(), getPriceDrops(p.category, p.sort, p.page)]);
  const pages = dropsTotalPages(data.total);
  if (p.page > 1 && data.items.length === 0 && p.page > pages) {
    redirect({ href: "/reduceri" + dropsQueryString({ ...p, page: pages }), locale });
  }
  const href = (over: Partial<DropsParams>) => `/reduceri${dropsQueryString({ ...p, ...over })}`;
  // Top two levels, plus the selected category when it is deeper (e.g. arriving from a category page's link).
  const cats = tree.filter((c) => c.depth <= 1 || c.path === p.category);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="max-w-3xl text-muted">
        {t("intro")}{" "}
        <Link href="/cum-ordonam" className="underline">
          {t("rules")}
        </Link>
      </p>
      <p className="text-sm">
        <a href={`/${locale}/reduceri/atom.xml`} type="application/atom+xml" className="text-accent-text underline">
          {t("feedLink")}
        </a>
      </p>
      <form method="get" action={`/${locale}/reduceri`} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm">
          {t("category")}
          <AutoSubmitSelect
            name="categorie"
            defaultValue={p.category ?? ""}
            className="max-w-72 rounded-lg border border-border bg-background px-2 py-1"
          >
            <option value="">{t("allCategories")}</option>
            {cats.map((c) => (
              <option key={c.id} value={c.path}>
                {c.depth > 0 ? "  — " : ""}
                {categoryName(c, locale)}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <label className="flex flex-col text-sm">
          {tl("sortLabel")}
          <AutoSubmitSelect name="sort" defaultValue={p.sort} className="rounded-lg border border-border bg-background px-2 py-1">
            {DROP_SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`sort.${s}`)}
              </option>
            ))}
          </AutoSubmitSelect>
        </label>
        <noscript>
          <button type="submit" className="rounded-lg border border-border px-2 py-1 text-sm">
            {tl("sortApply")}
          </button>
        </noscript>
      </form>
      <p role="status" className="text-muted">
        {t("count", { count: data.total })}
      </p>
      {data.items.length === 0 ? (
        <div className="rounded-xl border border-border-subtle bg-surface p-6">
          <h2 className="font-semibold">{t("emptyTitle")}</h2>
          <p className="text-muted">{p.category ? t("emptyFiltered") : t("emptyBody")}</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data.items.map((d) => (
            <DropCard key={d.offerId} drop={d} locale={loc} />
          ))}
        </ul>
      )}
      {pages > 1 ? (
        <nav aria-label={tl("pagination")} className="flex flex-wrap items-center gap-2">
          {p.page > 1 ? (
            <Link rel="prev" href={href({ page: p.page - 1 })} className="rounded-lg border border-border px-3 py-1">
              {tl("prev")}
            </Link>
          ) : null}
          {pageWindow(p.page, pages).map((n, i) =>
            n === null ? (
              <span key={`gap-${i}`} aria-hidden="true">
                …
              </span>
            ) : n === p.page ? (
              <span key={n} aria-current="page" className="rounded-lg bg-accent px-3 py-1 font-semibold text-accent-contrast">
                {n}
              </span>
            ) : (
              <Link key={n} href={href({ page: n })} className="rounded-lg border border-border px-3 py-1" aria-label={tl("pageN", { n })}>
                {n}
              </Link>
            ),
          )}
          {p.page < pages ? (
            <Link rel="next" href={href({ page: p.page + 1 })} className="rounded-lg border border-border px-3 py-1">
              {tl("next")}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
