import { describe, expect, it } from "vitest";
import { buildSecurityTxt, getLegalOperator, isOperatorComplete } from "@/lib/legal/operator";
import ro from "../../messages/ro.json";
import en from "../../messages/en.json";

describe("legal operator", () => {
  it("reads and trims the env, empty values become null", () => {
    const op = getLegalOperator({
      LEGAL_OPERATOR_NAME: "  Ion Popescu ",
      LEGAL_OPERATOR_ADDRESS: "",
      LEGAL_OPERATOR_EMAIL: "contact@example.org",
    });
    expect(op).toEqual({ name: "Ion Popescu", address: null, email: "contact@example.org" });
    expect(isOperatorComplete(op)).toBe(false);
  });

  it("builds an RFC 9116 security.txt only with a contact email", () => {
    const now = new Date("2026-12-01T00:00:00Z");
    expect(buildSecurityTxt({ name: null, address: null, email: null }, "https://x.test", now)).toBeNull();
    const txt = buildSecurityTxt({ name: null, address: null, email: "sec@example.org" }, "https://x.test/", now);
    expect(txt).toContain("Contact: mailto:sec@example.org");
    expect(txt).toContain("Expires: 2027-05-30T00:00:00.000Z");
    expect(txt).toContain("Canonical: https://x.test/.well-known/security.txt");
  });
});

describe("legal pages", () => {
  const pages = ["PrivacyPage", "TermsPage", "CookiesPage", "LegalInfoPage"] as const;
  it.each(pages)("%s has the same sections in ro and en, an update date and only https links", (ns) => {
    const r = ro[ns] as { updated: string; sections: { p: string[]; links?: { href: string }[] }[] };
    const e = en[ns] as typeof r;
    expect(r.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(e.updated).toBe(r.updated);
    expect(e.sections.length).toBe(r.sections.length);
    r.sections.forEach((s, i) => {
      expect(e.sections[i].p.length).toBe(s.p.length);
      expect(e.sections[i].links?.length ?? 0).toBe(s.links?.length ?? 0);
      for (const l of s.links ?? []) expect(l.href).toMatch(/^https:\/\//);
    });
  });

  it("the privacy policy names the operator as a private individual, with no company fields", () => {
    expect(ro.LegalOperator).not.toHaveProperty("cui");
    expect(ro.LegalOperator.status).toMatch(/persoană fizică/i);
  });
});
