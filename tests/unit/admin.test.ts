import { describe, expect, it } from "vitest";
import { flashForDbError, isFlashCode, safeAdminBack, withFlash } from "@/lib/admin/feedback";
import {
  decideReportSchema,
  feedSourceSchema,
  merchantSchema,
  moderateReviewSchema,
  parseIdList,
  parseSetting,
  parseSettingsForm,
  parseSynonymTerms,
  settingToInput,
  synonymsFormSchema,
} from "@/lib/admin/schemas";
import { formatBytes } from "@/lib/admin/format";

describe("safeAdminBack", () => {
  it.each([
    ["/ro/admin", "ro", "/ro/admin"],
    ["/ro/admin/merchants/12", "ro", "/ro/admin/merchants/12"],
    ["/en/admin/categories?merchant=3&show=all", "en", "/en/admin/categories?merchant=3&show=all"],
    ["https://evil.example/ro/admin", "ro", "/ro/admin"],
    ["//evil.example", "ro", "/ro/admin"],
    ["/ro/admin//evil", "ro", "/ro/admin"],
    ["/ro/cont", "ro", "/ro/admin"],
    ["/en/admin", "ro", "/ro/admin"],
    ["/ro/admin/x?a=<script>", "ro", "/ro/admin"],
    [undefined, "en", "/en/admin"],
    ["/ro/admin", "xx", "/ro/admin"],
  ])("%s (%s) -> %s", (back, locale, expected) => {
    expect(safeAdminBack(back, locale)).toBe(expected);
  });
});

describe("withFlash", () => {
  it("adds the code and replaces an earlier one", () => {
    expect(withFlash("/ro/admin/users", "ok", "saved")).toBe("/ro/admin/users?ok=saved");
    expect(withFlash("/ro/admin/users?q=a&err=invalid", "ok", "roleChanged")).toBe("/ro/admin/users?q=a&ok=roleChanged");
  });
  it("maps database error codes", () => {
    expect(flashForDbError("42501")).toBe("denied");
    expect(flashForDbError("22023")).toBe("invalid");
    expect(flashForDbError("P0001")).toBe("refused");
    expect(flashForDbError("P0002")).toBe("notFound");
    expect(flashForDbError("23505")).toBe("duplicate");
    expect(flashForDbError(undefined)).toBe("failed");
    expect(isFlashCode("saved")).toBe(true);
    expect(isFlashCode("<b>")).toBe(false);
  });
});

describe("parseIdList", () => {
  it("dedupes, ignores junk and caps at 500", () => {
    expect(parseIdList(["3", "1", "3", "x", "-2", "0"])).toEqual([3, 1]);
    expect(parseIdList("4, 5 6")).toEqual([4, 5, 6]);
    expect(parseIdList(null)).toEqual([]);
    expect(parseIdList(Array.from({ length: 600 }, (_, i) => String(i + 1)))).toHaveLength(500);
  });
});

describe("merchantSchema", () => {
  const base = { slug: "emag", name: "eMAG", website: "https://www.emag.ro", has_affiliate: "on", affiliate_network: "2performant", is_active: "on" };
  it("accepts a valid affiliate merchant", () => {
    const r = merchantSchema.parse(base);
    expect(r).toMatchObject({ has_affiliate: true, affiliate_network: "2performant", is_active: true, description: null });
  });
  it("requires a network for affiliate merchants and a valid slug/url", () => {
    expect(merchantSchema.safeParse({ ...base, affiliate_network: "" }).success).toBe(false);
    expect(merchantSchema.safeParse({ ...base, slug: "Bad Slug" }).success).toBe(false);
    expect(merchantSchema.safeParse({ ...base, website: "javascript:alert(1)" }).success).toBe(false);
    expect(merchantSchema.parse({ ...base, has_affiliate: undefined, affiliate_network: "" })).toMatchObject({ has_affiliate: false, affiliate_network: null });
  });
});

describe("unchecked checkboxes (absent from FormData)", () => {
  it("merchant without has_affiliate / is_active keys parses as false", () => {
    const form = { slug: "shop-x", name: "Shop X", website: "https://shop.example", affiliate_network: "" };
    expect(merchantSchema.parse(form)).toMatchObject({ has_affiliate: false, is_active: false, affiliate_network: null });
  });
  it("feed without is_active key parses as inactive", () => {
    const form = { name: "F", type: "direct_csv", url: "https://f.example/x.csv", options: "", schedule_minutes: "360" };
    expect(feedSourceSchema.parse(form).is_active).toBe(false);
  });
  it("report decision without remove_review key", () => {
    expect(decideReportSchema.parse({ report_id: "1", decision: "dismissed", reason: "Motiv suficient de lung." }).remove_review).toBe(false);
  });
});

describe("feedSourceSchema", () => {
  const base = { name: "Feed", type: "direct_csv", url: "https://shop.example/feed.csv?token=x", options: "", schedule_minutes: "360", is_active: "on" };
  it("parses options JSON and bounds the schedule", () => {
    expect(feedSourceSchema.parse(base).options).toEqual({});
    expect(feedSourceSchema.parse({ ...base, options: '{"delimiter":";"}' }).options).toEqual({ delimiter: ";" });
    expect(feedSourceSchema.safeParse({ ...base, options: "[1]" }).success).toBe(false);
    expect(feedSourceSchema.safeParse({ ...base, options: "{bad" }).success).toBe(false);
    expect(feedSourceSchema.safeParse({ ...base, schedule_minutes: "5" }).success).toBe(false);
    expect(feedSourceSchema.safeParse({ ...base, type: "scraper" }).success).toBe(false);
    expect(feedSourceSchema.safeParse({ ...base, url: "file:///etc/passwd" }).success).toBe(false);
  });
});

describe("moderation schemas", () => {
  it("needs a statement of reasons to reject or remove", () => {
    expect(moderateReviewSchema.safeParse({ review_id: "1", action: "approve" }).success).toBe(true);
    expect(moderateReviewSchema.safeParse({ review_id: "1", action: "reject", reason: "scurt" }).success).toBe(false);
    expect(moderateReviewSchema.safeParse({ review_id: "1", action: "reject", reason: "Conține date personale ale unui angajat." }).success).toBe(true);
  });
  it("removing a review only with an actioned notice", () => {
    const ok = { report_id: "2", decision: "actioned", reason: "Recenzie publicitară (spam).", remove_review: "on" };
    expect(decideReportSchema.parse(ok).remove_review).toBe(true);
    expect(decideReportSchema.safeParse({ ...ok, decision: "dismissed" }).success).toBe(false);
    expect(decideReportSchema.safeParse({ ...ok, remove_review: undefined, decision: "dismissed" }).success).toBe(true);
  });
});

describe("settings", () => {
  it("parses numbers (decimal comma too), ints and lists within bounds", () => {
    expect(parseSetting("match_auto", "0,9")).toBe(0.9);
    expect(parseSetting("match_auto", "1.5")).toBeNull();
    expect(parseSetting("mpn_min_length", "4.5")).toBeNull();
    expect(parseSetting("offer_stale_hours", "48")).toBe(48);
    expect(parseSetting("allowed_currencies", "RON\nEUR, RON")).toEqual(["RON", "EUR"]);
    expect(parseSetting("allowed_currencies", "")).toBeNull();
    expect(parseSetting("allowed_currencies", "lei")).toBeNull();
    expect(parseSetting("mpn_stoplist", "")).toEqual([]);
  });
  it("requires review < auto", () => {
    expect(parseSettingsForm({ match_auto: "0.8", match_review: "0.85" }).errors).toContain("match_order");
    const ok = parseSettingsForm({ match_auto: "0.9", match_review: "0.6", mpn_stoplist: "N/A\nNA" });
    expect(ok.errors).toEqual([]);
    expect(ok.values).toEqual({ match_auto: 0.9, match_review: 0.6, mpn_stoplist: ["N/A", "NA"] });
  });
  it("renders form values", () => {
    expect(settingToInput("mpn_stoplist", ["N/A", "-"])).toBe("N/A\n-");
    expect(settingToInput("match_auto", 0.85)).toBe("0.85");
  });
  it("formats bytes", () => {
    expect(formatBytes(2147483648, "en")).toBe("2 GB");
  });
});

import { bucharestLocalToIso, isoToBucharestLocal } from "@/lib/admin/time";
import { maintenanceSchema, staffRoleSchema } from "@/lib/admin/schemas";
import { isMaintenanceExempt, localeOfPath, maintenanceHtml, retryAfterSeconds } from "@/lib/maintenance/page";

describe("Bucharest datetime-local", () => {
  it("converts wall time to UTC across DST", () => {
    expect(bucharestLocalToIso("2026-12-05T22:00")).toBe("2026-12-05T20:00:00.000Z"); // EET +2
    expect(bucharestLocalToIso("2026-07-01T12:30")).toBe("2026-07-01T09:30:00.000Z"); // EEST +3
    expect(bucharestLocalToIso("")).toBeNull();
    expect(bucharestLocalToIso("2026-13-01T10:00")).toBeNull();
    expect(bucharestLocalToIso("bad")).toBeNull();
  });
  it("round-trips", () => {
    expect(isoToBucharestLocal("2026-12-05T20:00:00.000Z")).toBe("2026-12-05T22:00");
    expect(isoToBucharestLocal("2026-07-01T09:30:00Z")).toBe("2026-07-01T12:30");
    expect(isoToBucharestLocal(null)).toBe("");
  });
});

describe("staff and maintenance forms", () => {
  it("validates staff role changes", () => {
    expect(staffRoleSchema.safeParse({ email: " A@B.ro ", role: "moderator", reason: "ajută la recenzii" }).data?.email).toBe("a@b.ro");
    expect(staffRoleSchema.safeParse({ email: "a@b.ro", role: "owner", reason: "motiv bun" }).success).toBe(false);
    expect(staffRoleSchema.safeParse({ email: "a@b.ro", role: "none", reason: "x" }).success).toBe(false);
  });
  it("validates maintenance settings", () => {
    const ok = maintenanceSchema.safeParse({ enabled: "on", message_ro: "Revenim", starts_at: "", ends_at: "2026-12-05T22:00" });
    expect(ok.success).toBe(true);
    expect(ok.data).toMatchObject({ enabled: true, starts_at: null, ends_at: "2026-12-05T20:00:00.000Z", message_en: "" });
    expect(maintenanceSchema.safeParse({ enabled: "on", message_ro: "" }).success).toBe(false); // message required when on
    expect(maintenanceSchema.safeParse({ message_ro: "" }).data?.enabled).toBe(false);
    expect(
      maintenanceSchema.safeParse({ message_ro: "x", starts_at: "2026-12-05T22:00", ends_at: "2026-12-05T21:00" }).success,
    ).toBe(false);
  });
});

describe("maintenance page", () => {
  const status = { active: true, message_ro: "Lucrăm la <server>.\n\nRevenim.", message_en: "", ends_at: "2026-12-05T20:00:00Z" };
  it("exempts admin, sign-in and account only", () => {
    expect(isMaintenanceExempt("/ro/admin")).toBe(true);
    expect(isMaintenanceExempt("/en/admin/maintenance")).toBe(true);
    expect(isMaintenanceExempt("/ro/autentificare")).toBe(true);
    expect(isMaintenanceExempt("/ro/cont/alerte")).toBe(true);
    expect(isMaintenanceExempt("/en/alerte/dezabonare")).toBe(true);
    expect(isMaintenanceExempt("/ro")).toBe(false);
    expect(isMaintenanceExempt("/ro/administrator")).toBe(false);
    expect(isMaintenanceExempt("/ro/p/telefon")).toBe(false);
    expect(localeOfPath("/en/p/x")).toBe("en");
    expect(localeOfPath("/")).toBe("ro");
  });
  it("renders an escaped message, falls back to Romanian, shows the end time", () => {
    const ro = maintenanceHtml(status, "ro");
    expect(ro).toContain("Lucrăm la &lt;server&gt;.");
    expect(ro).toContain("<p>Revenim.</p>");
    expect(ro).toContain("22:00");
    const en = maintenanceHtml({ ...status, ends_at: null }, "en");
    expect(en).toContain('lang="en"');
    expect(en).toContain("Lucrăm la"); // no English text -> Romanian message
    expect(en).toContain("We will be back soon.");
  });
  it("computes Retry-After", () => {
    const now = Date.parse("2026-12-05T19:00:00Z");
    expect(retryAfterSeconds("2026-12-05T20:00:00Z", now)).toBe(3600);
    expect(retryAfterSeconds("2026-12-05T19:00:10Z", now)).toBe(60);
    expect(retryAfterSeconds("2026-12-09T19:00:00Z", now)).toBe(86_400);
    expect(retryAfterSeconds(null, now)).toBe(3600);
  });
});

describe("parseSynonymTerms", () => {
  it("splits, normalizes, de-duplicates and keeps a trailing *", () => {
    expect(parseSynonymTerms("Telefo*, SMARTPHONE*\ncăști; casti ,  head  set")).toEqual(["telefo*", "smartphone*", "casti", "head set"]);
  });
  it("accepts phrases of up to 4 words, a prefix * on any word", () => {
    expect(parseSynonymTerms("Placă  Video, GPU, masin* de spalat*")).toEqual(["placa video", "gpu", "masin* de spalat*"]);
    expect(parseSynonymTerms("a b c d e, gpu")).toBeNull(); // first word too short
    expect(parseSynonymTerms("placa video rtx noua mare, gpu")).toBeNull(); // 5 words
    expect(parseSynonymTerms("placa video, " + Array(4).fill("x".repeat(15)).join(" "))).toBeNull(); // over 60 characters
  });
  it("rejects bad terms and wrong group sizes", () => {
    expect(parseSynonymTerms("tv")).toBeNull(); // one term
    expect(parseSynonymTerms("a, tv")).toBeNull(); // too short
    expect(parseSynonymTerms("wi-fi, wireless")).toBeNull(); // punctuation
    expect(parseSynonymTerms("*tv, televizor")).toBeNull(); // leading *
    expect(parseSynonymTerms("tv**, televizor")).toBeNull();
    expect(parseSynonymTerms(Array.from({ length: 13 }, (_, i) => `t${i}x`).join(","))).toBeNull();
    expect(parseSynonymTerms("x".repeat(31) + ", tv")).toBeNull();
    expect(synonymsFormSchema.safeParse({ id: "", terms: "tv, televiz*" }).data).toEqual({ id: null, terms: ["tv", "televiz*"] });
    expect(synonymsFormSchema.safeParse({ id: "7", terms: "tv" }).success).toBe(false);
  });
});
