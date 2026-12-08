import { describe, expect, it } from "vitest";
import { isMalformedPath } from "@/lib/security/path";

describe("isMalformedPath", () => {
  it("flags undecodable escapes only", () => {
    expect(isMalformedPath("/ro/p/%E0%A4%A")).toBe(true);
    expect(isMalformedPath("/ro/c/%")).toBe(true);
    expect(isMalformedPath("/ro/c/%C8%9B")).toBe(false);
    expect(isMalformedPath("/ro/cautare")).toBe(false);
  });
});

describe("badRequestHtml", () => {
  it("answers in the path's language, Romanian by default, with a home link", async () => {
    const { badRequestHtml, badRequestLocale } = await import("@/lib/security/bad-request");
    expect(badRequestLocale("/en/p/%FF")).toBe("en");
    expect(badRequestLocale("/ro/p/%FF")).toBe("ro");
    expect(badRequestLocale("/%FF")).toBe("ro");
    expect(badRequestLocale("/enx/%FF")).toBe("ro");
    const ro = badRequestHtml("ro");
    expect(ro).toContain('<html lang="ro">');
    expect(ro).toContain("Adresă greșită");
    expect(ro).toContain('<a href="/ro">');
    expect(ro).not.toContain("<script");
    expect(badRequestHtml("en")).toContain('<a href="/en">Back to the home page</a>');
  });
});
