import { getTranslations } from "next-intl/server";
import { routing, type Locale } from "@/i18n/routing";
import { SITE_URL } from "@/lib/app-version";
import { getPriceDrops } from "@/lib/catalog/queries";
import { DROPS_FEED_HEADERS, DROPS_FEED_SIZE, dropsAtomXml } from "@/lib/drops-feed";
import { formatPrice } from "@/lib/format";
import { omnibusDisplay } from "@/lib/product/omnibus";

// Atom feed of /reduceri (DECISIONS "Price drops feed"): newest drops first, same rules and wording as the page.
// Rendered per request (cheap: one RPC, 50 rows); readers and proxies cache it via Cache-Control (15 min).
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  if (!(routing.locales as readonly string[]).includes(raw)) return new Response("Not found", { status: 404 });
  const locale = raw as Locale;
  const [t, th, data] = await Promise.all([
    getTranslations({ locale, namespace: "DropsFeed" }),
    getTranslations({ locale, namespace: "Home" }),
    getPriceDrops(null, "newest", 1, DROPS_FEED_SIZE),
  ]);
  const base = SITE_URL.replace(/\/$/, "");
  const entries = data.items.flatMap((d) => {
    const omni = omnibusDisplay({ price: d.price, oldPrice: null, lowest30d: d.lowest30d, historyDays: d.historyDays });
    if (omni.kind !== "reduction") return [];
    const lowest = omni.partial
      ? th("lowestPartial", { price: formatPrice(omni.lowest, locale), days: omni.days })
      : th("lowest30", { price: formatPrice(omni.lowest, locale) });
    return [
      {
        key: `${d.offerId}-${d.periodStart}`,
        title: t("entryTitle", { title: d.product.title, price: formatPrice(d.price, locale), percent: omni.percent }),
        summary: t("entrySummary", { merchant: d.merchantName, lowest }),
        url: `${base}/${locale}/p/${d.product.slug}`,
        updated: d.periodStart,
      },
    ];
  });
  const xml = dropsAtomXml({
    selfUrl: `${base}/${locale}/reduceri/atom.xml`,
    pageUrl: `${base}/${locale}/reduceri`,
    locale,
    title: t("title"),
    subtitle: t("subtitle"),
    host: new URL(base).hostname,
    entries,
    now: new Date().toISOString(),
  });
  return new Response(xml, { headers: DROPS_FEED_HEADERS });
}
