import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { preconnect } from "react-dom";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { pickClientMessages } from "@/i18n/client-messages";
import { routing } from "@/i18n/routing";
import { NOINDEX, SITE_URL } from "@/lib/app-version";
import { QueryProvider } from "@/components/query-provider";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { DemoCatalogNotice } from "@/components/layout/demo-catalog-notice";
import { SwRegister } from "@/components/pwa/sw-register";
import { CompareBar } from "@/components/compare/compare-bar";
import { storageOrigin } from "@/lib/storage";
import "../globals.css";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: t("title"), template: `%s · Pretzuri` },
    description: t("description"),
    applicationName: "Pretzuri",
    appleWebApp: { capable: true, title: "Pretzuri", statusBarStyle: "default" },
    icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
    formatDetection: { telephone: false },
    robots: NOINDEX ? { index: false, follow: false } : undefined,
    alternates: { languages: { ro: "/ro", en: "/en" } },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light",
  themeColor: "#ffffff",
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  // Every page is dynamic: the CSP nonce is per request, so HTML cannot be prerendered.
  await connection();
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // Only the namespaces client components use (the full catalog is ~60 KB per page).
  const messages = pickClientMessages(await getMessages());
  const t = await getTranslations("Header");
  // Product images come from the Storage API host: open the connection early (the product image is the LCP).
  const imageOrigin = storageOrigin();
  if (imageOrigin) preconnect(imageOrigin);

  return (
    <html lang={locale} className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider messages={messages}>
          <QueryProvider>
            {/* WCAG 2.4.1: first Tab stop jumps past the header. */}
            <a
              href="#continut"
              className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-surface-raised focus:px-3 focus:py-2 focus:font-semibold"
            >
              {t("skipToContent")}
            </a>
            <SiteHeader />
            <DemoCatalogNotice />
            <main id="continut" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 focus:outline-none">
              {children}
            </main>
            <CompareBar />
            <SiteFooter />
            <SwRegister />
          </QueryProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
