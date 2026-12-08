import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { FavoriteButton } from "@/components/account/favorite-button";
import { ProductImage } from "@/components/product/product-image";
import { getAlertedProductIds, getFavorites } from "@/lib/account/queries";
import { requireUser } from "@/lib/auth/session";
import { formatDate, formatNumber, formatPrice } from "@/lib/format";
import { priceSince } from "@/lib/account/price-since";
import {
  FAVORITE_SORTS,
  favoritesHref,
  parseFavoriteSort,
  sortFavorites,
} from "@/lib/account/favorites-list";
import { productImageUrl } from "@/lib/storage";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ ordine?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Favorites" });
  return { title: t("title") };
}

export default async function FavoritesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireUser(locale, "/cont/favorite");
  const [t, items, alerted] = await Promise.all([
    getTranslations("Favorites"),
    getFavorites(),
    getAlertedProductIds(),
  ]);
  const loc = locale as Locale;
  const sort = parseFavoriteSort((await searchParams).ordine);
  const shown = sortFavorites(items, sort);
  const pill = (on: boolean) =>
    `rounded-full border px-3 py-1 ${on ? "border-accent bg-accent/10 font-semibold" : "border-border-subtle hover:underline"}`;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      {items.length === 0 ? (
        <p className="text-muted">{t("empty")}</p>
      ) : (
        <>
          {items.length > 1 ? (
            <nav
              aria-label={t("sortLabel")}
              className="flex flex-wrap gap-2 text-sm"
              data-testid="favorite-sorts"
            >
              {FAVORITE_SORTS.map((o) => (
                <Link
                  key={o}
                  href={favoritesHref(o)}
                  aria-current={o === sort ? "page" : undefined}
                  className={pill(o === sort)}
                >
                  {t(`sort_${o}`)}
                </Link>
              ))}
            </nav>
          ) : null}
          <ul className="flex flex-col gap-3" data-testid="favorite-list">
            {shown.map(({ product: p, price_at_add, created_at }) => {
              const since = priceSince(
                price_at_add,
                p.min_price === null ? null : Number(p.min_price),
              );
              return (
                <li
                  key={p.id}
                  className="flex items-center gap-3 rounded-xl border border-border-subtle p-3"
                >
                  <ProductImage
                    src={productImageUrl(p.image_path)}
                    alt=""
                    size={64}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <Link
                      href={`/p/${p.slug}`}
                      className="font-semibold hover:underline"
                    >
                      {p.title}
                    </Link>
                    {p.min_price !== null ? (
                      <span className="text-sm">
                        {t("fromPrice", {
                          price: formatPrice(Number(p.min_price), loc),
                        })}
                      </span>
                    ) : (
                      <span className="text-sm text-muted">
                        {t("noOffers")}
                      </span>
                    )}
                    {since ? (
                      <span
                        className="text-sm text-muted"
                        data-testid="price-since"
                      >
                        {t(`since_${since.dir}`, {
                          amount: formatPrice(since.amount, loc),
                          pct: `${formatNumber(since.pct, loc)} %`,
                          date: formatDate(created_at, loc),
                        })}
                      </span>
                    ) : null}
                    <Link
                      href={`/p/${p.slug}?alerta=1`}
                      className="w-fit text-sm underline"
                      data-testid="favorite-alert"
                      aria-label={t(alerted.has(p.id) ? "alertEditLabel" : "alertCreateLabel", { title: p.title })}
                    >
                      {t(alerted.has(p.id) ? "alertEdit" : "alertCreate")}
                    </Link>
                  </div>
                  <FavoriteButton
                    productId={p.id}
                    title={p.title}
                    initial
                    signedIn
                    returnTo={`/${locale}/cont/favorite`}
                    compact
                    refresh
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
