import { describe, expect, it } from "vitest";
import { DEFAULT_OG_IMAGE, localeAlternates, pageFromParam, pageMetadata } from "@/lib/seo";
import { homeJsonLd } from "@/lib/home-jsonld";
import { productJsonLd } from "@/lib/product-jsonld";

describe("localeAlternates", () => {
  it("keeps page 1 clean and makes ?pagina=N its own canonical", () => {
    expect(localeAlternates("ro", "/c/x")?.canonical).toBe("/ro/c/x");
    expect(localeAlternates("ro", "/c/x", 1)?.canonical).toBe("/ro/c/x");
    const a = localeAlternates("en", "/c/x", 3);
    expect(a?.canonical).toBe("/en/c/x?pagina=3");
    expect(a?.languages).toMatchObject({ ro: "/ro/c/x?pagina=3", "x-default": "/ro/c/x?pagina=3" });
  });
});

describe("pageFromParam", () => {
  it("parses valid page numbers only", () => {
    expect(pageFromParam("4")).toBe(4);
    expect(pageFromParam(["2", "9"])).toBe(2);
    for (const v of [undefined, "1", "0", "-2", "abc", "2.5"]) expect(pageFromParam(v)).toBe(1);
  });
});

describe("pageMetadata", () => {
  const m = pageMetadata({ locale: "ro", path: "/termeni", title: "Termeni", description: "Descriere" });
  it("builds Open Graph with absolute url, site name, locale and default image", () => {
    expect(m.openGraph).toMatchObject({
      title: "Termeni",
      description: "Descriere",
      siteName: "Pretzuri",
      locale: "ro_RO",
      type: "website",
    });
    expect((m.openGraph as { url: string }).url).toMatch(/^https?:\/\/.+\/ro\/termeni$/);
    expect((m.openGraph as { images: { url: string }[] }).images[0].url).toBe(DEFAULT_OG_IMAGE);
    expect(DEFAULT_OG_IMAGE).toMatch(/^https?:\/\//);
  });
  it("builds a large Twitter card", () => {
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Termeni", description: "Descriere" });
  });
  it("uses the given image, en locale and paged canonical", () => {
    const p = pageMetadata({ locale: "en", path: "/magazin/x", title: "T", description: "D", image: "https://i/x.jpg", page: 2 });
    expect((p.openGraph as { images: { url: string }[] }).images[0].url).toBe("https://i/x.jpg");
    expect((p.openGraph as { locale: string }).locale).toBe("en_US");
    expect((p.openGraph as { url: string }).url).toMatch(/\/en\/magazin\/x\?pagina=2$/);
  });
  it("can skip the title template", () => {
    expect(pageMetadata({ locale: "ro", path: "/", title: "T", description: "D", absoluteTitle: true }).title).toEqual({ absolute: "T" });
  });
});

describe("homeJsonLd", () => {
  const g = (homeJsonLd("ro", "ro-RO") as { "@graph": Record<string, unknown>[] })["@graph"];
  it("has a WebSite with SearchAction", () => {
    const site = g.find((n) => n["@type"] === "WebSite") as { potentialAction: Record<string, string> };
    expect(site.potentialAction["@type"]).toBe("SearchAction");
    expect(site.potentialAction.target).toMatch(/\/ro\/cautare\?q=\{search_term_string\}$/);
    expect(site.potentialAction["query-input"]).toBe("required name=search_term_string");
  });
  it("has an Organization with an absolute logo and no address/person data", () => {
    const org = g.find((n) => n["@type"] === "Organization") as Record<string, string>;
    expect(org.name).toBe("Pretzuri");
    expect(org.logo).toMatch(/^https?:\/\/.+\/icons\/icon-512\.png$/);
    expect(Object.keys(org)).not.toEqual(expect.arrayContaining(["address"]));
  });
});

describe("productJsonLd description", () => {
  it("carries the description", () => {
    const ld = productJsonLd({ title: "P", url: "u", image: null, description: "Meta text", brand: null, gtin: null, prices: [10] });
    expect(ld?.description).toBe("Meta text");
  });
});
