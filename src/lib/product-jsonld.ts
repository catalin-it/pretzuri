// schema.org Product JSON-LD for the product page (pure, unit-tested).
// Google's Product snippet needs one of offers / review / aggregateRating: without active offers we emit nothing
// (we have no product reviews), so the page never carries an invalid Product item.
// Offer prices are item prices; shipping is not part of schema.org Offer.price (the visible offers list shows both).

export type ProductLdInput = {
  title: string;
  url: string;
  image: string | null;
  description: string | null;
  brand: string | null;
  gtin: string | null;
  /** Active offers' item prices (RON: feeds in other currencies are rejected at import). */
  prices: number[];
};

const GTIN_RE = /^\d{8}$|^\d{12,14}$/;

export function productJsonLd(p: ProductLdInput): Record<string, unknown> | null {
  const prices = p.prices.filter((n) => Number.isFinite(n) && n > 0);
  if (prices.length === 0) return null;
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.title,
    url: p.url,
    ...(p.image ? { image: p.image } : {}),
    ...(p.description ? { description: p.description.slice(0, 5000) } : {}),
    ...(p.brand ? { brand: { "@type": "Brand", name: p.brand } } : {}),
    ...(p.gtin && GTIN_RE.test(p.gtin) ? { gtin: p.gtin } : {}),
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "RON",
      lowPrice: low.toFixed(2),
      highPrice: high.toFixed(2),
      offerCount: prices.length,
      url: p.url,
    },
  };
}
