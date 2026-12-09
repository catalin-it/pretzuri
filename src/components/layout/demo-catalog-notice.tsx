import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { DEMO_CATALOG } from "@/lib/app-version";

/** Site-wide notice while the catalog holds only sample-feed data (founder decision 2026-12-09, option A). */
export async function DemoCatalogNotice() {
  if (!DEMO_CATALOG) return null;
  const t = await getTranslations("DemoCatalog");
  return (
    <div className="border-b border-promoted bg-promoted-soft">
      <p role="note" data-testid="demo-catalog" className="mx-auto w-full max-w-6xl px-4 py-2 text-sm font-semibold">
        {t("text")}{" "}
        <Link href="/despre-noi" className="underline">
          {t("more")}
        </Link>
      </p>
    </div>
  );
}
