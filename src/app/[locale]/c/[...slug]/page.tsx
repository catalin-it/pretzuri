import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { ListingView } from "@/components/listing/listing-view";
import { type CategoryNode, getCategoryTree, getPriceDrops, pathPrefixes, searchListing } from "@/lib/catalog/queries";
import { categoryName } from "@/lib/catalog/names";
import { formatNumber, formatPrice } from "@/lib/format";
import { hasFilters, outOfRangePage, parseListingParams, toQueryString, type RawParams } from "@/lib/listing/params";
import { pageFromParam, pageMetadata } from "@/lib/seo";

type Props = { params: Promise<{ locale: string; slug: string[] }>; searchParams: Promise<RawParams> };

const SEGMENT = /^[a-z0-9-]{1,80}$/;

async function resolve(slug: string[]) {
  let segs: string[];
  try {
    segs = slug.map((s) => decodeURIComponent(s));
  } catch {
    return null; // malformed escape: 404, not 500
  }
  if (segs.length > 6 || !segs.every((s) => SEGMENT.test(s))) return null;
  const path = segs.join("/");
  const tree = await getCategoryTree();
  const node = tree.find((c) => c.path === path);
  if (!node) return null;
  return { node, tree, path };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ locale, slug }, sp] = await Promise.all([params, searchParams]);
  const r = await resolve(slug);
  if (!r) return {};
  const t = await getTranslations({ locale, namespace: "CategoryPage" });
  const name = categoryName(r.node, locale);
  const filtered = hasFilters(parseListingParams(sp)) || Object.keys(sp).some((k) => k !== "pagina");
  const meta = pageMetadata({
    locale,
    path: `/c/${r.path}`,
    title: name,
    description:
      Number(r.node.product_count) > 0
        ? t("descriptionCount", { name, count: Number(r.node.product_count) })
        : t("description", { name }),
    // Sorted/filtered variants keep a clean canonical; ?pagina=N is its own canonical page.
    page: filtered ? 1 : pageFromParam(sp.pagina),
  });
  // Filtered/sorted variants are not indexed; the canonical category page is.
  return { ...meta, robots: filtered ? { index: false, follow: true } : undefined };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const [{ locale, slug }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const r = await resolve(slug);
  if (!r) notFound();
  const { node, tree, path } = r;
  const t = await getTranslations("CategoryPage");

  const crumbs = pathPrefixes(path)
    .map((p) => tree.find((c) => c.path === p))
    .filter((c): c is CategoryNode => !!c)
    .map((c) => ({ href: `/c/${c.path}`, label: categoryName(c, locale) }));
  const children = tree.filter((c) => c.parent_id === node.id && Number(c.product_count) > 0);

  const listing = parseListingParams(sp, "offers");
  // Drops count: one row is enough (total_count comes with it); the link only shows when there is something to see.
  const [data, drops] = await Promise.all([searchListing(listing, path), getPriceDrops(path, "newest", 1, 1)]);
  const fix = outOfRangePage(listing, data.total, data.items.length);
  if (fix !== null) redirect({ href: `/c/${path}` + toQueryString({ ...listing, page: fix }, "offers"), locale });

  return (
    <div className="flex flex-col gap-4">
      <Breadcrumb items={crumbs} locale={locale} />
      <h1 className="text-2xl font-bold">{categoryName(node, locale)}</h1>
      {!hasFilters(listing) && listing.page === 1 && data.facets.total > 0 ? (
        // Facts from the catalog, no written copy: what the visitor (and a search engine) gets on this page.
        <p className="max-w-3xl text-muted" data-testid="category-intro">
          {t("intro", {
            name: categoryName(node, locale),
            count: data.facets.total,
            shops: data.facets.merchants.length,
          })}
          {data.facets.price.min !== null && data.facets.price.max !== null && data.facets.price.min < data.facets.price.max
            ? ` ${t("priceRange", {
                min: formatPrice(Number(data.facets.price.min), locale as Locale),
                max: formatPrice(Number(data.facets.price.max), locale as Locale),
              })}`
            : ""}
        </p>
      ) : null}
      {drops.total > 0 ? (
        <p className="text-sm">
          <Link href={`/reduceri?categorie=${encodeURIComponent(path)}`} className="underline" data-testid="category-drops">
            {t("dropsLink", { count: drops.total, name: categoryName(node, locale) })}
          </Link>
        </p>
      ) : null}
      {children.length > 0 ? (
        <nav aria-label={t("subcategories")}>
          <ul className="flex flex-wrap gap-2">
            {children.map((c) => (
              <li key={c.id}>
                <Link href={`/c/${c.path}`} className="inline-block rounded-full border border-border-subtle bg-surface px-3 py-1 text-sm hover:border-accent">
                  {categoryName(c, locale)}{" "}
                  <span className="text-muted">({formatNumber(Number(c.product_count), locale as Locale)})</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      <ListingView
        params={listing}
        items={data.items}
        total={data.total}
        facets={data.facets}
        basePath={`/c/${path}`}
        defaultSort="offers"
      />
    </div>
  );
}
