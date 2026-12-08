import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { ProductImage } from "@/components/product/product-image";
import { ShareButton } from "@/components/product/share-button";
import { SITE_URL } from "@/lib/app-version";
import { getProductLowest30d, getProductOffers, getProductsBySlugs } from "@/lib/catalog/queries";
import { lowestIndexes, parseCompareSlugs, unionSpecKeys, valuesDiffer } from "@/lib/compare/slugs";
import { formatPrice } from "@/lib/format";
import { localeAlternates } from "@/lib/seo";
import { productImageUrl, specText } from "@/lib/storage";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ComparePage" });
  return { title: t("title"), robots: { index: false, follow: true }, alternates: localeAlternates(locale, "/comparare") };
}

export default async function ComparePage({ params, searchParams }: Props) {
  const [{ locale }, sp] = await Promise.all([params, searchParams]);
  setRequestLocale(locale);
  const t = await getTranslations("ComparePage");
  const loc = locale as Locale;
  const products = await getProductsBySlugs(parseCompareSlugs(sp.p));

  if (products.length < 2) {
    return (
      <section className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-muted">{t("needTwo")}</p>
        <Link href="/" className="font-semibold text-accent-text underline">
          {t("browse")}
        </Link>
      </section>
    );
  }

  const extra = await Promise.all(
    products.map(async (p) => {
      const [offers, lowest] = await Promise.all([getProductOffers(p.id), getProductLowest30d(p.id)]);
      // Offers come in ranking order: the first one has the best total price.
      const best = offers[0] ? Number(offers[0].total_price ?? offers[0].price) : null;
      return { best, count: offers.length, lowest };
    }),
  );
  const specs = products.map((p) => (p.specs ?? {}) as Record<string, unknown>);
  const onlyDiff = sp.doar === "diferente";
  const rows = unionSpecKeys(specs).map((k) => {
    const values = specs.map((s) => specText(s[k]));
    return { k, values, differs: valuesDiffer(values) };
  });
  const diffCount = rows.filter((r) => r.differs).length;
  const shown = onlyDiff ? rows.filter((r) => r.differs) : rows;
  const bestLow = new Set(lowestIndexes(extra.map((e) => e.best)));
  const lowestLow = new Set(lowestIndexes(extra.map((e) => e.lowest)));
  const slugsParam = products.map((p) => p.slug).join(",");
  const dash = <span className="text-muted">–</span>;
  const lowestMark = (
    <span className="ml-1 rounded bg-surface px-1 text-xs font-semibold text-price-drop">{t("lowestMark")}</span>
  );

  // The comparison is in the URL: sharing it shares the same products (in the same order).
  const shareUrl = `${SITE_URL}/${locale}/comparare?p=${slugsParam}`;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <ShareButton url={shareUrl} title={t("shareTitle", { names: products.map((p) => p.title).join(" / ") })} />
      </div>
      {rows.length > 0 ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="text-muted">{t("diffSummary", { count: diffCount, total: rows.length })}</span>
          {diffCount > 0 || onlyDiff ? (
            <Link
              href={`/comparare?p=${slugsParam}${onlyDiff ? "" : "&doar=diferente"}`}
              className="font-semibold text-accent-text underline"
            >
              {onlyDiff ? t("showAll") : t("onlyDiff")}
            </Link>
          ) : null}
        </p>
      ) : null}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[36rem] table-fixed text-left text-sm">
          <caption className="sr-only">{t("caption")}</caption>
          <thead>
            <tr>
              <th scope="col" className="w-32 p-2">
                <span className="sr-only">{t("attribute")}</span>
              </th>
              {products.map((p) => (
                <th key={p.id} scope="col" className="p-2 align-top">
                  <Link href={`/p/${p.slug}`} className="flex flex-col gap-2 hover:underline">
                    <ProductImage src={productImageUrl(p.image_path)} alt={p.title} size={120} />
                    <span className="font-semibold">{p.title}</span>
                  </Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Row label={t("bestPrice")}>
              {extra.map((e, i) => (
                <td key={i} className="p-2 font-bold">
                  {e.best !== null ? formatPrice(e.best, loc) : dash}
                  {bestLow.has(i) ? lowestMark : null}
                </td>
              ))}
            </Row>
            <Row label={t("offers")}>
              {extra.map((e, i) => (
                <td key={i} className="p-2">
                  {e.count}
                </td>
              ))}
            </Row>
            <Row label={t("lowest30")}>
              {extra.map((e, i) => (
                <td key={i} className="p-2">
                  {e.lowest !== null ? formatPrice(e.lowest, loc) : dash}
                  {lowestLow.has(i) ? lowestMark : null}
                </td>
              ))}
            </Row>
            {shown.map((r) => (
              <Row key={r.k} label={r.k} differs={r.differs} differsLabel={t("differs")}>
                {r.values.map((v, i) => (
                  <td key={i} className="p-2">
                    {v || dash}
                  </td>
                ))}
              </Row>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Row({
  label,
  children,
  differs = false,
  differsLabel = "",
}: {
  label: string;
  children: React.ReactNode;
  differs?: boolean;
  differsLabel?: string;
}) {
  return (
    <tr className={`border-t border-border-subtle ${differs ? "bg-surface" : ""}`} data-differs={differs || undefined}>
      <th scope="row" className="p-2 font-medium text-muted">
        {label}
        {differs ? (
          <span className="ml-1 text-accent-text">
            <span aria-hidden="true">≠</span>
            <span className="sr-only"> ({differsLabel})</span>
          </span>
        ) : null}
      </th>
      {children}
    </tr>
  );
}
