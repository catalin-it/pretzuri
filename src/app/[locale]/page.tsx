import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { DropCard } from "@/components/product/drop-card";
import { ProductImage } from "@/components/product/product-image";
import { getRecentViews } from "@/lib/account/queries";
import { formatNumber, formatPrice } from "@/lib/format";
import { productImageUrl } from "@/lib/storage";
import { getCategoryTree, getDropCategories, getPriceDrops } from "@/lib/catalog/queries";
import { categoryName } from "@/lib/catalog/names";
import { localeAlternates } from "@/lib/seo";
import { JsonLd } from "@/components/seo/json-ld";
import { SITE_URL } from "@/lib/app-version";
import { bcp47 } from "@/lib/format";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  return { alternates: localeAlternates(locale, "/") };
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const loc = locale as Locale;
  const t = await getTranslations("Home");
  const [tree, drops, recent, dropCats] = await Promise.all([
    getCategoryTree(),
    getPriceDrops(null, "newest", 1, 8),
    getRecentViews(8), // signed-in users only (view history, 90 days); [] otherwise
    getDropCategories(6),
  ]);
  const roots = tree.filter((c) => c.depth === 0);

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-4 py-4">
        <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
        <p className="max-w-2xl text-lg text-muted">{t("intro")}</p>
      </section>

      {recent.length > 0 ? (
        <section aria-labelledby="recent-h" className="flex flex-col gap-3" data-testid="recent-views">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="recent-h" className="text-xl font-bold">
              {t("recentTitle")}
            </h2>
            <Link href="/cont/istoric" className="text-sm underline">
              {t("recentAll")}
            </Link>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
            {recent.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/p/${p.slug}`}
                  className="flex h-full flex-col gap-1 rounded-xl border border-border-subtle bg-surface-raised p-2 hover:border-accent"
                >
                  <ProductImage src={productImageUrl(p.image_path)} alt="" size={96} />
                  <span className="line-clamp-2 text-sm font-medium">{p.title}</span>
                  {p.min_price !== null ? (
                    <span className="text-sm font-bold">{formatPrice(Number(p.min_price), loc)}</span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="cats-h" className="flex flex-col gap-3">
        <h2 id="cats-h" className="text-xl font-bold">
          {t("categories")}
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {roots.map((c) => (
            <li key={c.id}>
              <Link
                href={`/c/${c.path}`}
                className="flex h-full flex-col gap-1 rounded-xl border border-border-subtle bg-surface p-3 hover:border-accent"
              >
                <span className="font-semibold">{categoryName(c, locale)}</span>
                <span className="text-sm text-muted">{t("products", { count: Number(c.product_count) })}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {drops.items.length > 0 ? (
        <section aria-labelledby="drops-h" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="drops-h" className="text-xl font-bold">
              {t("drops")}
            </h2>
            <Link href="/reduceri" className="text-sm underline">
              {t("allDrops")}
            </Link>
          </div>
          {dropCats.length > 0 ? (
            <nav aria-label={t("dropCategories")} data-testid="drop-categories">
              <ul className="flex flex-wrap gap-2">
                {dropCats.map((c) => (
                  <li key={c.path}>
                    <Link
                      href={`/reduceri?categorie=${encodeURIComponent(c.path)}`}
                      className="inline-block rounded-full border border-border-subtle bg-surface px-3 py-1 text-sm hover:border-accent"
                    >
                      {categoryName(c, locale)} <span className="text-muted">({formatNumber(c.drops, loc)})</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {drops.items.map((d) => (
              <DropCard key={d.offerId} drop={d} locale={loc} />
            ))}
          </ul>
        </section>
      ) : null}
      {/* WebSite: lets search engines show the site name. No SearchAction (Google retired the sitelinks search box). */}
      <JsonLd data={{ "@context": "https://schema.org", "@type": "WebSite", name: "Pretzuri", url: `${SITE_URL}/${locale}`, inLanguage: bcp47(loc) }} />
      <p className="text-sm text-muted">
        {t("totalProducts", { count: roots.reduce((s, c) => s + Number(c.product_count), 0) })} ·{" "}
        <Link href="/cum-ordonam" className="underline">
          {t("howWeRank")}
        </Link>
      </p>
    </div>
  );
}
