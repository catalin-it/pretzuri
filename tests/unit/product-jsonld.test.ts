import { describe, expect, it } from "vitest";
import { productJsonLd } from "@/lib/product-jsonld";

const base = {
  title: "Phone X",
  url: "https://x.ro/ro/p/phone-x",
  image: null,
  description: null,
  brand: null,
  gtin: null,
  prices: [] as number[],
};

describe("productJsonLd", () => {
  it("is null without active offers (Google requires offers, review or aggregateRating)", () => {
    expect(productJsonLd(base)).toBeNull();
    expect(productJsonLd({ ...base, prices: [0, Number.NaN] })).toBeNull();
  });

  it("aggregates item prices in RON with two decimals", () => {
    const ld = productJsonLd({ ...base, prices: [3899, 3868.99, 3870.5] })!;
    expect(ld["@type"]).toBe("Product");
    expect(ld.offers).toEqual({
      "@type": "AggregateOffer",
      priceCurrency: "RON",
      lowPrice: "3868.99",
      highPrice: "3899.00",
      offerCount: 3,
      url: base.url,
    });
    expect(ld).not.toHaveProperty("image");
    expect(ld).not.toHaveProperty("brand");
  });

  it("adds optional fields; gtin only when it is 8, 12, 13 or 14 digits; description capped", () => {
    const ld = productJsonLd({
      ...base,
      prices: [10],
      image: "https://img/x.webp",
      description: "d".repeat(6000),
      brand: "Acme",
      gtin: "0194253026501",
    })!;
    expect(ld.brand).toEqual({ "@type": "Brand", name: "Acme" });
    expect(ld.gtin).toBe("0194253026501");
    expect((ld.description as string).length).toBe(5000);
    expect(productJsonLd({ ...base, prices: [10], gtin: "12345" })).not.toHaveProperty("gtin");
    expect(productJsonLd({ ...base, prices: [10], gtin: "ABC12345678" })).not.toHaveProperty("gtin");
  });
});
