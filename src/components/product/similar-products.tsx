import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getSimilarProducts } from "@/lib/catalog/queries";
import { getFavoriteIds } from "@/lib/account/queries";
import { ProductCard } from "@/components/listing/product-card";

/**
 * "Similar products" below the product details: same category, close title. Its own section and heading, never
 * part of the offers list (offer ranking is unaffected). Renders nothing when there is no close match.
 */
export async function SimilarProducts({ productId, slug }: { productId: number; slug: string }) {
  const items = await getSimilarProducts(productId);
  if (items.length === 0) return null;
  const [t, favorites] = await Promise.all([getTranslations("ProductPage"), getFavoriteIds(items.map((i) => Number(i.id)))]);
  return (
    <section aria-labelledby="similar-h" className="flex flex-col gap-3" data-testid="similar-products">
      <h2 id="similar-h" className="text-xl font-bold">
        {t("similarTitle")}
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <ProductCard key={item.id} item={item} favorite={favorites ? favorites.has(Number(item.id)) : null} />
        ))}
      </ul>
      {/* Side-by-side comparison with one click: the compare page reads the products from the URL. */}
      <nav aria-label={t("compareWithLabel")} className="text-sm" data-testid="compare-with">
        <span className="text-muted">{t("compareWith")} </span>
        {items.slice(0, 3).map((item, i) => (
          <span key={item.id}>
            {i > 0 ? <span className="text-muted"> · </span> : null}
            <Link href={`/comparare?p=${slug},${item.slug}`} className="underline">
              {item.title}
            </Link>
          </span>
        ))}
      </nav>
    </section>
  );
}
