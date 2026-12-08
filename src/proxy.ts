import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { getServerCatalogUrl, getSupabaseEnv, serverAuthFetch } from "./lib/supabase/env";
import {
  getMaintenanceStatus,
  isMaintenanceExempt,
  localeOfPath,
  maintenanceHtml,
  retryAfterSeconds,
} from "./lib/maintenance/page";
import { canonicalRedirect } from "./lib/security/canonical-host";
import { badRequestHtml, badRequestLocale } from "./lib/security/bad-request";
import { isMalformedPath } from "./lib/security/path";
import { buildCsp, generateNonce } from "./lib/security/csp";

// Next.js 16 `proxy` (formerly middleware):
//  0. canonical origin (301): www -> apex, HTTP via the reverse proxy -> HTTPS; maintenance mode (503),
//  1. per-request CSP nonce,
//  2. refresh the Supabase session cookies (only when a session cookie exists),
//  3. next-intl locale routing.
// No DB calls and no auth redirects here; layouts/pages do them.
const intlMiddleware = createMiddleware(routing);

// Self-contained HTML answers of the proxy (maintenance, bad request): inline styles only, no scripts.
const STATIC_PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

type CookieToSet = { name: string; value: string; options: Parameters<NextResponse["cookies"]["set"]>[2] };

export default async function proxy(request: NextRequest) {
  const canonical = canonicalRedirect({
    host: request.headers.get("host"),
    forwardedProto: request.headers.get("x-forwarded-proto"),
    viaProxy: request.headers.has("x-real-ip"),
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
    pathAndSearch: request.nextUrl.pathname + request.nextUrl.search,
  });
  if (canonical) return NextResponse.redirect(canonical, 301);
  if (isMalformedPath(request.nextUrl.pathname)) {
    return new NextResponse(badRequestHtml(badRequestLocale(request.nextUrl.pathname)), {
      status: 400,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex",
        "Content-Security-Policy": STATIC_PAGE_CSP,
      },
    });
  }

  // Maintenance mode (admin setting, ends by itself at its end time): public pages answer 503 with the message.
  const path = request.nextUrl.pathname;
  if (!isMaintenanceExempt(path)) {
    const { anonKey } = getSupabaseEnv();
    const m = await getMaintenanceStatus(getServerCatalogUrl(), anonKey);
    if (m.active) {
      return new NextResponse(maintenanceHtml(m, localeOfPath(path)), {
        status: 503,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store",
          "Retry-After": String(retryAfterSeconds(m.ends_at)),
          "X-Robots-Tag": "noindex",
          "Content-Security-Policy": STATIC_PAGE_CSP,
        },
      });
    }
  }

  const nonce = generateNonce();
  const csp = buildCsp({
    nonce,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    isDev: process.env.NODE_ENV === "development",
  });
  request.headers.set("x-nonce", nonce);
  request.headers.set("content-security-policy", csp);

  const pending: CookieToSet[] = [];
  const extraHeaders: Record<string, string> = {};

  // Anonymous visitors (most traffic of a price comparator) cost nothing here.
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith("sb-"));
  if (hasSession) {
    const { url, anonKey } = getSupabaseEnv();
    const fetchImpl = serverAuthFetch();
    const supabase = createServerClient(url, anonKey, {
      ...(fetchImpl ? { global: { fetch: fetchImpl } } : {}),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet, headers) {
          for (const { name, value, options } of cookiesToSet) {
            request.cookies.set(name, value);
            pending.push({ name, value, options });
          }
          Object.assign(extraHeaders, headers);
        },
      },
    });
    await supabase.auth.getClaims();
  }

  const response = intlMiddleware(request);
  response.headers.set("Content-Security-Policy", csp);
  for (const { name, value, options } of pending) response.cookies.set(name, value, options);
  for (const [key, value] of Object.entries(extraHeaders)) response.headers.set(key, value);
  return response;
}

export const config = {
  // Skip API routes, the /go redirect, Next internals and any file with an extension.
  matcher: ["/((?!api|go/|_next|_vercel|serwist|.*\\..*).*)"],
};
