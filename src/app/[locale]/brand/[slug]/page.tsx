import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListingView } from "@/components/listing/listing-view";
import { getBrandBySlug, getBrandListing, type Facets } from "@/lib/catalog/queries";
import { hasFilters, outOfRangePage, parseListingParams, toQueryString, type RawParams } from "@/lib/listing/params";
import { pageFromParam, pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<RawParams> };

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

async function resolve(raw: string) {
  let slug: string;
  try {
    slug = decodeURIComponent(raw);
  } catch {
    return null; // malformed escape: 404, not 500
  }
  if (slug.length > 100 || !SLUG.test(slug)) return null;
  return getBrandBySlug(slug);
}

/** The brand is fixed by the URL: a "brand" query parameter is ignored (and never written back into links). */
function listingParams(sp: RawParams) {
  return { ...parseListingParams(sp, "offers"), brandIds: [] };
}

// search_facets cannot filter by brand, so the brand page shows the price filter only (no counts from other brands).
const NO_FACETS: Facets = { total: 0, price: { min: null, max: null }, brands: [], inStock: 0, freeShipping: 0, merchants: [], specs: {} };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ locale, slug }, sp] = await Promise.all([params, searchParams]);
  const brand = await resolve(slug);
  if (!brand) return {};
  const t = await getTranslations({ locale, namespace: "BrandPage" });
  const filtered = hasFilters(listingParams(sp)) || Object.keys(sp).some((k) => k !== "pagina");
  const meta = pageMetadata({
    locale,
    path: `/brand/${brand.slug}`,
    title: t("title", { brand: brand.name }),
    description: t("description", { brand: brand.name, count: brand.productCount }),
    page: filtered ? 1 : pageFromParam(sp.pagina),
  });
  return { ...meta, robots: filtered ? { index: false, follow: true } : undefined };
}

export default async function BrandPage({ params, searchParams }: Props) {
  const [{ locale, slug }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const brand = await resolve(slug);
  if (!brand) notFound();
  const t = await getTranslations("BrandPage");
  const listing = listingParams(sp);
  const data = await getBrandListing(listing, brand.id);
  const base = `/brand/${brand.slug}`;
  const fix = outOfRangePage(listing, data.total, data.items.length);
  if (fix !== null) redirect({ href: base + toQueryString({ ...listing, page: fix }, "offers"), locale });

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb items={[{ href: base, label: brand.name }]} locale={locale} />
      <h1 className="text-2xl font-bold">{t("title", { brand: brand.name })}</h1>
      {!hasFilters(listing) && listing.page === 1 ? (
        <p className="max-w-3xl text-muted" data-testid="brand-intro">
          {t("intro", { brand: brand.name, count: brand.productCount })}
        </p>
      ) : null}
      <ListingView params={listing} items={data.items} total={data.total} facets={NO_FACETS} basePath={base} defaultSort="offers" />
    </div>
  );
}
