import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { pageWindow } from "@/lib/listing/params";

/** Numbered pager (prev / window of pages / next). `hrefFor(n)` builds the locale-less link of page n. */
export async function ListingPager({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (n: number) => string }) {
  if (pages <= 1) return null;
  const t = await getTranslations("Listing");
  return (
    <nav aria-label={t("pagination")} className="flex flex-wrap items-center gap-2">
      {page > 1 ? (
        <Link rel="prev" href={hrefFor(page - 1)} className="rounded-lg border border-border px-3 py-1">
          {t("prev")}
        </Link>
      ) : null}
      {pageWindow(page, pages).map((n, i) =>
        n === null ? (
          <span key={`gap-${i}`} aria-hidden="true">
            …
          </span>
        ) : n === page ? (
          <span key={n} aria-current="page" className="rounded-lg bg-accent px-3 py-1 font-semibold text-accent-contrast">
            {n}
          </span>
        ) : (
          <Link key={n} href={hrefFor(n)} className="rounded-lg border border-border px-3 py-1" aria-label={t("pageN", { n })}>
            {n}
          </Link>
        ),
      )}
      {page < pages ? (
        <Link rel="next" href={hrefFor(page + 1)} className="rounded-lg border border-border px-3 py-1">
          {t("next")}
        </Link>
      ) : null}
    </nav>
  );
}
