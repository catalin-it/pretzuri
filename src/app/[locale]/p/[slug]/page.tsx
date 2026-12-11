import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { after } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Breadcrumb, type Crumb } from "@/components/ui/breadcrumb";
import { JsonLd } from "@/components/seo/json-ld";
import { productJsonLd } from "@/lib/product-jsonld";
import { OffersList } from "@/components/product/offers-list";
import { SimilarProducts } from "@/components/product/similar-products";
import { ShareButton } from "@/components/product/share-button";
import { PriceHistory } from "@/components/product/price-history";
import { ProductImage } from "@/components/product/product-image";
import { AlertForm } from "@/components/account/alert-form";
import { FavoriteButton } from "@/components/account/favorite-button";
import { getProductUserState, viewRecorder } from "@/lib/account/queries";
import { alertPrice, suggestedTarget } from "@/lib/alerts/rules";
import { getSessionUser } from "@/lib/auth/session";
import { loginHref } from "@/lib/auth/links";
import { SITE_URL } from "@/lib/app-version";
import {
  type ProductDetail,
  getCategoryTree,
  getPriceHistory,
  getProductBySlug,
  getProductLowest30d,
  getProductOffers,
  getRedirectTarget,
  pathPrefixes,
} from "@/lib/catalog/queries";
import { categoryName } from "@/lib/catalog/names";
import { isProductSlug } from "@/lib/compare/slugs";
import { formatDateTime, formatPrice } from "@/lib/format";
import { latestOfferCheck } from "@/lib/product/freshness";
import { dailyMinSeries, daysSince } from "@/lib/product/price-chart";
import { pageMetadata } from "@/lib/seo";
import { productImageUrl, specText } from "@/lib/storage";

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams?: Promise<{ alerta?: string | string[] }> };

async function load(slug: string): Promise<ProductDetail | null> {
  if (!isProductSlug(slug)) return null;
  return getProductBySlug(slug);
}

function one<T>(v: T | T[] | null): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : v;
}

type MetaT = Awaited<ReturnType<typeof getTranslations<"ProductPage">>>;
function metaDescription(t: MetaT, p: { title: string; min_price: number | string | null; offer_count: number }, locale: string): string {
  const min = p.min_price === null ? null : Number(p.min_price);
  return min !== null
    ? t("metaDescription", { title: p.title, price: formatPrice(min, locale as Locale), count: p.offer_count })
    : t("metaDescriptionNoPrice", { title: p.title });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await load(slug);
  if (!p) return {};
  const t = await getTranslations({ locale, namespace: "ProductPage" });
  const image = productImageUrl(p.image_path);
  return pageMetadata({
    locale,
    path: `/p/${p.slug}`,
    title: p.title,
    description: metaDescription(t, p, locale),
    image,
  });
}

export default async function ProductPage({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  // ?alerta=1 (link from the favorites page): open the alert form right away.
  const openAlert = (await searchParams)?.alerta === "1";
  setRequestLocale(locale);
  const product = await load(slug);
  if (!product) {
    const target = isProductSlug(slug) ? await getRedirectTarget(slug) : null;
    if (target && target !== slug) permanentRedirect(`/${locale}/p/${target}`);
    notFound();
  }
  const t = await getTranslations("ProductPage");
  const brand = one(product.brand);
  const category = one(product.category);

  const [offers, history, lowest30, tree, user] = await Promise.all([
    getProductOffers(product.id),
    getPriceHistory(product.id),
    getProductLowest30d(product.id),
    getCategoryTree(),
    getSessionUser(),
  ]);
  const userState = user ? await getProductUserState(product.id) : null;
  // View history (signed-in users only): one upsert after the response is sent.
  if (user) after(await viewRecorder(user.id, product.id));

  const crumbs: Crumb[] = [];
  if (category) {
    for (const p of pathPrefixes(category.path)) {
      const c = tree.find((n) => n.path === p);
      if (c) crumbs.push({ href: `/c/${c.path}`, label: categoryName(c, locale) });
    }
  }
  crumbs.push({ href: `/p/${product.slug}`, label: product.title });

  const checkedAt = latestOfferCheck(offers);
  const now = new Date();
  const series = dailyMinSeries(
    history.map((h) => ({ offer_id: h.offer_id, price: Number(h.price), recorded_at: h.recorded_at })),
    {
      now,
      days: daysSince(history[0]?.recorded_at, now),
      activeOfferIds: offers.map((o) => o.offer_id),
      current: new Map(offers.map((o) => [o.offer_id, Number(o.price)])),
    },
  );

  const specs = Object.entries((product.specs ?? {}) as Record<string, unknown>).filter(([, v]) => specText(v) !== "");
  const image = productImageUrl(product.image_path);
  const totals = offers.map((o) => Number(o.total_price ?? o.price));
  const low = totals.length ? Math.min(...totals) : null;
  const high = totals.length ? Math.max(...totals) : null;
  const url = `${SITE_URL}/${locale}/p/${product.slug}`;
  const productLd = productJsonLd({
    title: product.title,
    url,
    image,
    description: product.description || metaDescription(t, product, locale),
    brand: brand?.name ?? null,
    gtin: product.gtins?.[0] ?? null,
    prices: offers.map((o) => Number(o.price)),
  });
  const returnTo = `/${locale}/p/${product.slug}`;
  const alertCurrent = alertPrice(
    offers.map((o) => ({ totalPrice: Number(o.total_price ?? o.price), isActive: true, availability: o.availability })),
  );

  return (
    <article className="flex flex-col gap-6">
      <Breadcrumb items={crumbs} locale={locale} />
      <div className="grid gap-6 md:grid-cols-[minmax(0,20rem)_1fr]">
        <ProductImage src={image} alt={product.title} size={320} priority="high" />
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-bold">{product.title}</h1>
          {brand ? (
            <p className="text-muted">
              {product.offer_count > 0 && brand.slug
                ? t.rich("brandLinked", {
                    brand: brand.name,
                    link: (chunks) => (
                      <Link href={`/brand/${brand.slug}`} className="underline" data-testid="brand-link" title={t("brandLinkLabel", { brand: brand.name })}>
                        {chunks}
                      </Link>
                    ),
                  })
                : t("brand", { brand: brand.name })}
            </p>
          ) : null}
          {low !== null && high !== null ? (
            <p className="text-lg">
              {low === high
                ? t("priceSingle", { price: formatPrice(low, locale as Locale), count: offers.length })
                : t("priceRange", {
                    low: formatPrice(low, locale as Locale),
                    high: formatPrice(high, locale as Locale),
                    count: offers.length,
                  })}
            </p>
          ) : null}
          {lowest30 !== null ? (
            <p className="text-sm text-muted">{t("lowest30", { price: formatPrice(lowest30, locale as Locale) })}</p>
          ) : null}
          <div className="flex flex-wrap items-start gap-2">
            <FavoriteButton
              productId={product.id}
              title={product.title}
              initial={userState?.favorite ?? false}
              signedIn={!!user}
              returnTo={returnTo}
            />
            {user ? (
              <AlertForm
                productId={product.id}
                currentPrice={alertCurrent}
                suggested={suggestedTarget(alertCurrent)}
                initial={userState?.alert ?? null}
                autoOpen={openAlert}
              />
            ) : (
              <a
                href={loginHref(returnTo)}
                className="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-contrast hover:bg-accent-hover"
              >
                <span aria-hidden="true">🔔 </span>
                {t("alert")}
              </a>
            )}
            <ShareButton url={url} title={product.title} />
          </div>
          {!user ? <p className="text-xs text-muted">{t("accountsHint")}</p> : null}
        </div>
      </div>

      <section aria-labelledby="offers-h" className="flex flex-col gap-3">
        <h2 id="offers-h" className="text-xl font-bold">
          {t("offersTitle", { count: offers.length })}
        </h2>
        <p className="text-sm text-muted">
          {t("rankingNote")}{" "}
          <Link href="/cum-ordonam" className="underline">
            {t("rankingLink")}
          </Link>
        </p>
        <OffersList offers={offers} />
        {checkedAt ? (
          <p className="text-sm text-muted" data-testid="offers-checked">
            {t("offersChecked", { date: formatDateTime(checkedAt, locale as Locale) })}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="history-h" className="flex flex-col gap-3">
        <h2 id="history-h" className="text-xl font-bold">
          {t("historyTitle")}
        </h2>
        <PriceHistory series={series} slug={product.slug} />
      </section>

      {specs.length > 0 ? (
        <section aria-labelledby="specs-h" className="flex flex-col gap-3">
          <h2 id="specs-h" className="text-xl font-bold">
            {t("specsTitle")}
          </h2>
          <table className="w-full max-w-2xl text-left text-sm">
            <tbody>
              {specs.map(([k, v]) => (
                <tr key={k} className="border-t border-border-subtle">
                  <th scope="row" className="w-1/2 py-2 pr-4 font-medium text-muted">
                    {k}
                  </th>
                  <td className="py-2">{specText(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {product.description ? (
        <section aria-labelledby="desc-h" className="flex flex-col gap-2">
          <h2 id="desc-h" className="text-xl font-bold">
            {t("descriptionTitle")}
          </h2>
          <p className="max-w-3xl whitespace-pre-line text-sm [overflow-wrap:anywhere]">{product.description}</p>
        </section>
      ) : null}

      <SimilarProducts productId={product.id} slug={product.slug} />

      {productLd ? <JsonLd data={productLd} /> : null}
    </article>
  );
}
