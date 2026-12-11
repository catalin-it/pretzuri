import { SITE_URL } from "@/lib/app-version";

/** Home page JSON-LD: WebSite (with sitelinks SearchAction) + Organization. No address/person data (private operator). */
export function homeJsonLd(locale: string, inLanguage: string): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}/#website`,
        name: "Pretzuri",
        url: `${SITE_URL}/${locale}`,
        inLanguage,
        potentialAction: {
          "@type": "SearchAction",
          target: `${SITE_URL}/${locale}/cautare?q={search_term_string}`,
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "Organization",
        "@id": `${SITE_URL}/#organization`,
        name: "Pretzuri",
        url: SITE_URL,
        logo: `${SITE_URL}/icons/icon-512.png`,
      },
    ],
  };
}
