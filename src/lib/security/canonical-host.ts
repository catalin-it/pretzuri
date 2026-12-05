// www -> apex redirect (e.g. www.pretzuri.ro -> pretzuri.ro). Pure (unit-tested). The canonical origin comes from
// NEXT_PUBLIC_SITE_URL, so no domain is hard-coded.

/** Redirect target when `host` is the www alias of the site's host, otherwise null. */
export function wwwRedirect(host: string | null, siteUrl: string | undefined, pathAndSearch: string): string | null {
  if (!host || !siteUrl) return null;
  let site: URL;
  try {
    site = new URL(siteUrl);
  } catch {
    return null;
  }
  const h = host.toLowerCase().replace(/:\d+$/, "");
  if (site.hostname.startsWith("www.") || h !== `www.${site.hostname}`) return null;
  const path = pathAndSearch.startsWith("/") ? pathAndSearch : `/${pathAndSearch}`;
  return `${site.origin}${path}`;
}
