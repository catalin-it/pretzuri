import { describe, expect, it } from "vitest";
import { buildCsp, buildStaticCsp } from "@/lib/security/csp";
import { offlineUrlFor, shouldBypassCache } from "@/lib/pwa/cache-rules";
import { canonicalRedirect } from "@/lib/security/canonical-host";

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

describe("canonical redirect", () => {
  const base = { forwardedProto: "https", viaProxy: true, siteUrl: "https://pretzuri.ro", pathAndSearch: "/ro/p/x?a=1" };
  it("sends www to the apex, keeps path and query", () => {
    expect(canonicalRedirect({ ...base, host: "www.pretzuri.ro" })).toBe("https://pretzuri.ro/ro/p/x?a=1");
    expect(canonicalRedirect({ ...base, host: "WWW.pretzuri.ro:443" })).toBe("https://pretzuri.ro/ro/p/x?a=1");
  });
  it("sends plain HTTP through the reverse proxy to HTTPS (one hop, also for www)", () => {
    expect(canonicalRedirect({ ...base, host: "pretzuri.ro", forwardedProto: "http" })).toBe("https://pretzuri.ro/ro/p/x?a=1");
    expect(canonicalRedirect({ ...base, host: "www.pretzuri.ro", forwardedProto: "http" })).toBe("https://pretzuri.ro/ro/p/x?a=1");
    expect(canonicalRedirect({ ...base, host: "dev.pretzuri.ro", forwardedProto: "http", siteUrl: "https://dev.pretzuri.ro" })).toBe(
      "https://dev.pretzuri.ro/ro/p/x?a=1",
    );
  });
  it("leaves canonical, direct and foreign requests alone", () => {
    expect(canonicalRedirect({ ...base, host: "pretzuri.ro" })).toBeNull();
    expect(canonicalRedirect({ ...base, host: "pretzuri.ro", forwardedProto: "http", viaProxy: false })).toBeNull();
    expect(canonicalRedirect({ ...base, host: "web:3000", forwardedProto: "http", viaProxy: false })).toBeNull();
    expect(canonicalRedirect({ ...base, host: "dev.pretzuri.ro", siteUrl: "https://dev.pretzuri.ro" })).toBeNull();
    expect(canonicalRedirect({ ...base, host: "www.dev.pretzuri.ro" })).toBeNull();
    expect(canonicalRedirect({ ...base, host: "evil.example", forwardedProto: "http" })).toBeNull();
    expect(canonicalRedirect({ ...base, host: "www.pretzuri.ro", siteUrl: undefined })).toBeNull();
    expect(canonicalRedirect({ ...base, host: null })).toBeNull();
    expect(canonicalRedirect({ ...base, host: "localhost:3000", forwardedProto: "http", siteUrl: "http://localhost:3000" })).toBeNull();
  });
});
