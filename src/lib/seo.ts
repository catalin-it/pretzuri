import type { Metadata } from "next";
import { routing } from "@/i18n/routing";
import { SITE_URL } from "@/lib/app-version";

/** Default Open Graph image (1200x630), served by src/app/og-default.png/route.tsx. */
export const DEFAULT_OG_IMAGE = `${SITE_URL}/og-default.png`;

const OG_LOCALES: Record<string, string> = { ro: "ro_RO", en: "en_US" };

/** Canonical + hreflang alternates for a locale-less path (same Romanian slugs in every locale). */
export function localeAlternates(locale: string, path: string, page = 1): Metadata["alternates"] {
  const p = path === "/" ? "" : path;
  // Paged listings (?pagina=N, N>1) are their own canonical page; page 1 stays clean.
  const q = page > 1 ? `?pagina=${page}` : "";
  const languages: Record<string, string> = {};
  for (const l of routing.locales) languages[l] = `/${l}${p}${q}`;
  languages["x-default"] = `/${routing.defaultLocale}${p}${q}`;
  return { canonical: `/${locale}${p}${q}`, languages };
}

/** Page number from a raw `pagina` search param (1 when missing or invalid). */
export function pageFromParam(raw: string | string[] | undefined): number {
  const v = Array.isArray(raw) ? raw[0] : raw;
  const n = Number(v);
  return Number.isInteger(n) && n > 1 ? n : 1;
}

export type PageMetaInput = {
  locale: string;
  path: string;
  title: string;
  description: string;
  image?: string | null;
  page?: number;
  type?: "website" | "article";
  /** Skip the "%s · Pretzuri" title template (home page). */
  absoluteTitle?: boolean;
};

/** title/description/alternates + Open Graph + Twitter card for a public page. */
export function pageMetadata(i: PageMetaInput): Metadata {
  const alternates = localeAlternates(i.locale, i.path, i.page ?? 1);
  const url = `${SITE_URL}${alternates?.canonical as string}`;
  const image = i.image || DEFAULT_OG_IMAGE;
  return {
    title: i.absoluteTitle ? { absolute: i.title } : i.title,
    description: i.description,
    alternates,
    openGraph: {
      title: i.title,
      description: i.description,
      url,
      siteName: "Pretzuri",
      locale: OG_LOCALES[i.locale] ?? OG_LOCALES.ro,
      type: i.type ?? "website",
      images: [{ url: image, ...(image === DEFAULT_OG_IMAGE ? { width: 1200, height: 630 } : {}) }],
    },
    twitter: { card: "summary_large_image", title: i.title, description: i.description, images: [image] },
  };
}
