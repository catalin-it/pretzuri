// Localized 400 page for URLs the app cannot decode (see isMalformedPath). Served by the proxy before next-intl runs,
// so it is plain HTML built from the message files, like the maintenance page.
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

type Locale = "ro" | "en";
const TEXT: Record<Locale, typeof ro.BadRequest> = { ro: ro.BadRequest, en: en.BadRequest };

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Locale from the raw path prefix only (the rest of the path cannot be decoded). Romanian by default. */
export function badRequestLocale(pathname: string): Locale {
  return pathname === "/en" || pathname.startsWith("/en/") ? "en" : "ro";
}

export function badRequestHtml(locale: Locale): string {
  const t = TEXT[locale];
  return (
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">` +
    `<title>${escapeHtml(t.title)}</title><style>` +
    "body{font-family:system-ui,sans-serif;max-width:36rem;margin:12vh auto;padding:0 1.25rem;color:#1a1a1a;line-height:1.55}" +
    "h1{color:#0b6e4f;font-size:1.6rem}a{color:#0b6e4f}" +
    `</style></head><body><main><h1>${escapeHtml(t.title)}</h1><p>${escapeHtml(t.body)}</p>` +
    `<p><a href="/${locale}">${escapeHtml(t.home)}</a></p></main></body></html>`
  );
}
