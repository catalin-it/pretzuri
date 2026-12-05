import { describe, expect, it } from "vitest";
import { buildCsp, buildStaticCsp } from "@/lib/security/csp";
import { offlineUrlFor, shouldBypassCache } from "@/lib/pwa/cache-rules";
import { wwwRedirect } from "@/lib/security/canonical-host";

describe("CSP", () => {
  it("uses a nonce and strict-dynamic, no unsafe-inline scripts", () => {
    const csp = buildCsp({ nonce: "abc", supabaseUrl: "https://api-dev.pretzuri.ro" });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("connect-src 'self' https://api-dev.pretzuri.ro wss://api-dev.pretzuri.ro");
    expect(csp).toContain("frame-ancestors 'none'");
  });
  it("ignores an invalid Supabase URL", () => {
    expect(buildStaticCsp("javascript:alert(1)")).toContain("connect-src 'self';");
  });
});

describe("service worker cache rules", () => {
  const origin = "https://dev.pretzuri.ro";
  it("never caches API, auth or token URLs", () => {
    expect(shouldBypassCache({ url: `${origin}/api/health`, origin })).toBe(true);
    expect(shouldBypassCache({ url: `${origin}/ro/p/x?token=1`, origin })).toBe(true);
    expect(shouldBypassCache({ url: `${origin}/icons/icon-192.png`, origin, hasAuthorization: true })).toBe(true);
  });
  it("picks the offline page of the URL locale, default ro", () => {
    expect(offlineUrlFor("/en/p/abc", ["ro", "en"], "ro")).toBe("/en/offline");
    expect(offlineUrlFor("/xx", ["ro", "en"], "ro")).toBe("/ro/offline");
  });
});

describe("www redirect", () => {
  it("sends www.<site host> to the site origin, keeps path and query", () => {
    expect(wwwRedirect("www.pretzuri.ro", "https://pretzuri.ro", "/ro/p/x?a=1")).toBe("https://pretzuri.ro/ro/p/x?a=1");
    expect(wwwRedirect("WWW.pretzuri.ro:443", "https://pretzuri.ro", "/")).toBe("https://pretzuri.ro/");
  });
  it("leaves every other host alone", () => {
    expect(wwwRedirect("pretzuri.ro", "https://pretzuri.ro", "/")).toBeNull();
    expect(wwwRedirect("dev.pretzuri.ro", "https://dev.pretzuri.ro", "/")).toBeNull();
    expect(wwwRedirect("www.dev.pretzuri.ro", "https://pretzuri.ro", "/")).toBeNull();
    expect(wwwRedirect("www.pretzuri.ro", undefined, "/")).toBeNull();
    expect(wwwRedirect(null, "https://pretzuri.ro", "/")).toBeNull();
  });
});
