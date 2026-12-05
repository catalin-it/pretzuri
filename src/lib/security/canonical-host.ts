// Canonical-origin redirects, done by the app (no redirect container). Pure (unit-tested). The canonical origin comes
// from NEXT_PUBLIC_SITE_URL, so no domain is hard-coded.
//  - www.<site host> -> <site host> (e.g. www.pretzuri.ro -> pretzuri.ro)
//  - plain HTTP through the reverse proxy -> HTTPS (DSM forwards port 80 with X-Forwarded-Proto: http)

export type CanonicalInput = {
  host: string | null;
  /** X-Forwarded-Proto as set by the reverse proxy. */
  forwardedProto: string | null;
  /** True when the request came through the reverse proxy (it sets X-Real-IP). Direct requests to the container
   * (Docker healthcheck, E2E on the compose network) are never redirected. */
  viaProxy: boolean;
  siteUrl: string | undefined;
  pathAndSearch: string;
};

/** Redirect target (absolute URL), or null when the request is already canonical. */
export function canonicalRedirect(i: CanonicalInput): string | null {
  if (!i.host || !i.siteUrl) return null;
  let site: URL;
  try {
    site = new URL(i.siteUrl);
  } catch {
    return null;
  }
  const h = i.host.toLowerCase().replace(/:\d+$/, "");
  const isSite = h === site.hostname;
  const isWww = !site.hostname.startsWith("www.") && h === `www.${site.hostname}`;
  if (!isSite && !isWww) return null;
  const insecure =
    site.protocol === "https:" && i.viaProxy && (i.forwardedProto ?? "").split(",")[0].trim().toLowerCase() === "http";
  if (!isWww && !insecure) return null;
  const path = i.pathAndSearch.startsWith("/") ? i.pathAndSearch : `/${i.pathAndSearch}`;
  return `${site.origin}${path}`;
}
