import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ProductImage } from "@/components/product/product-image";
import type { PriceDrop } from "@/lib/catalog/queries";
import { formatPrice } from "@/lib/format";
import { omnibusDisplay } from "@/lib/product/omnibus";
import { productImageUrl } from "@/lib/storage";

/** A reduced offer (home page and /reduceri): price, struck 30-day lowest, percent, Omnibus label. */
export async function DropCard({ drop, locale }: { drop: PriceDrop; locale: Locale }) {
  const t = await getTranslations("Home");
  const omni = omnibusDisplay({ price: drop.price, oldPrice: null, lowest30d: drop.lowest30d, historyDays: drop.historyDays });
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-border-subtle bg-surface-raised p-3" data-testid="drop">
      <Link href={`/p/${drop.product.slug}`} className="flex flex-col gap-2 hover:underline">
        <ProductImage src={productImageUrl(drop.product.image_path)} alt={drop.product.title} size={140} />
        <span className="line-clamp-2 font-semibold">{drop.product.title}</span>
      </Link>
      <span className="text-sm text-muted">{drop.merchantName}</span>
      <span className="text-lg font-bold">{formatPrice(drop.price, locale)}</span>
      {omni.kind === "reduction" ? (
        <span className="text-sm">
          <s className="text-muted">{formatPrice(omni.oldPrice, locale)}</s>{" "}
          <span className="font-semibold text-price-drop">−{omni.percent}%</span>
          <br />
          <span className="text-xs text-muted">
            {omni.partial
              ? t("lowestPartial", { price: formatPrice(omni.lowest, locale), days: omni.days })
              : t("lowest30", { price: formatPrice(omni.lowest, locale) })}
          </span>
        </span>
      ) : null}
    </li>
  );
}
