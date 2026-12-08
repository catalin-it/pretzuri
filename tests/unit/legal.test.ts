import { describe, expect, it } from "vitest";
import { buildSecurityTxt } from "@/lib/legal/operator";
import { contactSchema } from "@/lib/contact/schema";
import ro from "../../messages/ro.json";
import en from "../../messages/en.json";

describe("security.txt", () => {
  it("is RFC 9116 shaped and points to the contact form", () => {
    const txt = buildSecurityTxt("https://x.test/", new Date("2026-12-01T00:00:00Z"));
    expect(txt).toContain("Contact: https://x.test/en/contact?subiect=security");
    expect(txt).toContain("Expires: 2027-05-30T00:00:00.000Z");
    expect(txt).toContain("Canonical: https://x.test/.well-known/security.txt");
    expect(txt).not.toMatch(/mailto:/);
  });
});

describe("contact form", () => {
  const base = { category: "operator_data", name: "Ana Pop", email: "ana@example.org", reason: "x".repeat(20) } as const;

  it("accepts a valid request and normalizes an empty url", () => {
    const r = contactSchema.parse({ ...base, url: "" });
    expect(r.url).toBeNull();
    expect(r.locale).toBe("ro");
  });

  it("requires a reason of at least 20 characters", () => {
    expect(contactSchema.safeParse({ ...base, reason: "prea scurt" }).success).toBe(false);
    expect(contactSchema.safeParse({ ...base, reason: "   " + "y".repeat(19) + "   " }).success).toBe(false);
    expect(contactSchema.safeParse({ ...base, reason: undefined }).success).toBe(false);
  });

  it("rejects unknown categories, bad emails and non-http links", () => {
    expect(contactSchema.safeParse({ ...base, category: "sales" }).success).toBe(false);
    expect(contactSchema.safeParse({ ...base, email: "no-at-sign" }).success).toBe(false);
    expect(contactSchema.safeParse({ ...base, url: "javascript:alert(1)" }).success).toBe(false);
  });

  it("has a label for every category in both languages", () => {
    for (const c of ["operator_data", "gdpr", "dsa_notice", "authority", "consumer", "security", "partnership", "other"]) {
      expect(ro.Contact).toHaveProperty(`cat_${c}`);
      expect(en.Contact).toHaveProperty(`cat_${c}`);
    }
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

  it("publishes no operator name, address or email, only the contact form", () => {
    expect(Object.keys(ro.LegalOperator)).not.toContain("name");
    expect(Object.keys(ro.LegalOperator.labels)).toEqual(["status", "contact"]);
    const all = JSON.stringify([ro.PrivacyPage, ro.TermsPage, ro.LegalInfoPage, en.PrivacyPage, en.TermsPage, en.LegalInfoPage]);
    expect(all).not.toMatch(/email (address )?above|email de mai sus|mailto:/);
  });
});
