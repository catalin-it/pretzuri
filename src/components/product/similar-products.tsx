import { getTranslations } from "next-intl/server";
import { getSimilarProducts } from "@/lib/catalog/queries";
import { getFavoriteIds } from "@/lib/account/queries";
import { ProductCard } from "@/components/listing/product-card";

/**
 * "Similar products" below the product details: same category, close title. Its own section and heading, never
 * part of the offers list (offer ranking is unaffected). Renders nothing when there is no close match.
 */
export async function SimilarProducts({ productId }: { productId: number }) {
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
    </section>
  );
}
