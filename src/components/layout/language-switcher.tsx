"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";

const LABEL: Record<Locale, string> = { ro: "RO", en: "EN" };
const NAME_KEY = { ro: "langRo", en: "langEn" } as const;

function Switcher({ withQuery }: { withQuery: boolean }) {
  const t = useTranslations("Header");
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const search = useSearchParams();
  const query = withQuery ? Object.fromEntries(search.entries()) : undefined;
  return (
    <nav aria-label={t("language")}>
      <ul className="flex overflow-hidden rounded-lg border border-border text-sm font-semibold">
        {routing.locales.map((l) => (
          <li key={l}>
            {l === locale ? (
              <span aria-current="true" className="block bg-accent px-2 py-2 text-accent-contrast">
                {LABEL[l]}
              </span>
            ) : (
              <Link
                href={{ pathname, query }}
                locale={l}
                hrefLang={l}
                lang={l}
                aria-label={t("switchTo", { language: t(NAME_KEY[l]) })}
                className="block px-2 py-2 hover:bg-surface"
              >
                {LABEL[l]}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** RO / EN switch that keeps the current page (and its query) in the other language. */
export function LanguageSwitcher() {
  // useSearchParams needs a Suspense boundary; the fallback keeps the page, without the query.
  return (
    <Suspense fallback={<Switcher withQuery={false} />}>
      <Switcher withQuery />
    </Suspense>
  );
}
