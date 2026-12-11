import { isOneClickBody, parseUnsubscribeToken } from "@/lib/alerts/unsubscribe";
import { describe, expect, it } from "vitest";
import { alertPrice, alertStatus, dropThreshold, shouldNotify, suggestedTarget } from "@/lib/alerts/rules";
import { formatPrice } from "@/lib/format";
import {
  alertSchema,
  deletionConfirmed,
  emailSchema,
  otpSchema,
  parsePriceInput,
  passwordSchema,
  pushSubscriptionSchema,
  reportSchema,
  reviewSchema,
  safeNextPath,
} from "@/lib/account/schemas";
import { exportFileName, shapeExport, type ExportInput } from "@/lib/account/export";
import { rewriteOrigin } from "@/lib/supabase/env";
import { loginHref } from "@/lib/auth/links";
import {
  contactNotifyMessage,
  digestItems,
  digestMessage,
  emailMessage,
  feedHealthMessage,
  jobHealthMessage,
  noticeMessage,
  formatLei,
  isAllowedPushEndpoint,
  pushPayload,
  timingSafeEqual,
} from "../../supabase/functions/alerts-dispatch/text";

const NOW = new Date("2026-11-25T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();

describe("alert decision rules", () => {
  const base = { isActive: true, targetPrice: 100, lastNotifiedAt: null, lastNotifiedPrice: null };

  it("uses the lowest total price of active, available offers", () => {
    expect(
      alertPrice([
        { totalPrice: 90, isActive: true, availability: "out_of_stock" },
        { totalPrice: 95, isActive: false, availability: "in_stock" },
        { totalPrice: 99, isActive: true, availability: "unknown" },
        { totalPrice: 120, isActive: true, availability: "in_stock" },
      ]),
    ).toBe(99);
    expect(alertPrice([{ totalPrice: 50, isActive: true, availability: "out_of_stock" }])).toBeNull();
  });

  it("fires when the price reaches the target, never when paused or above", () => {
    expect(shouldNotify(base, 100, NOW)).toBe(true);
    expect(shouldNotify(base, 80, NOW)).toBe(true);
    expect(shouldNotify(base, 100.01, NOW)).toBe(false);
    expect(shouldNotify(base, null, NOW)).toBe(false);
    expect(shouldNotify({ ...base, isActive: false }, 50, NOW)).toBe(false);
  });

  it("re-notifies only on a further drop or after 7 days", () => {
    const notified = { ...base, lastNotifiedAt: daysAgo(1), lastNotifiedPrice: 90 };
    expect(shouldNotify(notified, 90, NOW)).toBe(false);
    expect(shouldNotify(notified, 95, NOW)).toBe(false);
    expect(shouldNotify(notified, 89.99, NOW)).toBe(true);
    expect(shouldNotify({ ...notified, lastNotifiedAt: daysAgo(6.9) }, 90, NOW)).toBe(false);
    expect(shouldNotify({ ...notified, lastNotifiedAt: daysAgo(7.1) }, 95, NOW)).toBe(true);
  });

  it("status and suggested target", () => {
    expect(alertStatus(base, 120)).toBe("waiting");
    expect(alertStatus(base, 100)).toBe("reached");
    expect(alertStatus({ ...base, isActive: false }, 50)).toBe("paused");
    expect(suggestedTarget(1000)).toBe(950);
    expect(suggestedTarget(99.99)).toBe(94);
    expect(suggestedTarget(null)).toBeNull();
  });
});

describe("alert variants (any drop, back in stock)", () => {
  const base = { isActive: true, targetPrice: 100, lastNotifiedAt: null, lastNotifiedPrice: null };
  it("drop threshold: at least 1 leu and at least 1 % below the reference (SQL alert_drop_threshold)", () => {
    expect(dropThreshold(200)).toBe(198);
    expect(dropThreshold(50)).toBe(49);
    expect(dropThreshold(1999.99)).toBe(1979.99);
    expect(dropThreshold(0.5)).toBe(0.01);
    expect(dropThreshold(150.5)).toBe(148.99); // never rounded up to a smaller drop
    expect(dropThreshold(100)).toBe(99);
  });
  it("drop: fires at or below the threshold, even right after a notification (the threshold moved)", () => {
    const a = { ...base, kind: "drop" as const, targetPrice: 198, lastNotifiedAt: NOW.toISOString(), lastNotifiedPrice: 200 };
    expect(shouldNotify(a, 198.5, NOW)).toBe(false);
    expect(shouldNotify(a, 198, NOW)).toBe(true);
    expect(shouldNotify({ ...a, isActive: false }, 150, NOW)).toBe(false);
  });
  it("stock: fires as soon as there is an available price; status texts per kind", () => {
    const a = { ...base, kind: "stock" as const };
    expect(shouldNotify(a, null, NOW)).toBe(false);
    expect(shouldNotify(a, 5000, NOW)).toBe(true);
    expect(alertStatus(a, 5000)).toBe("waiting_stock");
    expect(alertStatus({ ...a, kind: "drop" }, 1)).toBe("waiting_drop");
    expect(alertStatus({ ...a, isActive: false }, 1)).toBe("paused");
  });
});

describe("validation schemas", () => {
  it("email, code, password", () => {
    expect(emailSchema.parse("  Ana@Example.RO ")).toBe("ana@example.ro");
    expect(emailSchema.safeParse("nope").success).toBe(false);
    expect(otpSchema.safeParse("123456").success).toBe(true);
    expect(otpSchema.safeParse("12345").success).toBe(false);
    expect(otpSchema.safeParse("12345a").success).toBe(false);
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(passwordSchema.safeParse("a long enough phrase").success).toBe(true);
    expect(passwordSchema.safeParse("ă".repeat(40)).success).toBe(false); // 80 bytes > bcrypt's 72
  });

  it("alert form: positive target, at least one channel, rounded to bani", () => {
    expect(alertSchema.parse({ productId: "7", targetPrice: "99.999", notifyPush: false, notifyEmail: true })).toEqual({
      productId: 7,
      kind: "target",
      targetPrice: 100,
      notifyPush: false,
      notifyEmail: true,
    });
    // Variants: no target needed for "drop" / "stock"; "target" without a price is invalid.
    expect(alertSchema.safeParse({ productId: 7, kind: "drop", notifyPush: false, notifyEmail: true }).success).toBe(true);
    expect(alertSchema.safeParse({ productId: 7, kind: "stock", notifyPush: true, notifyEmail: false }).success).toBe(true);
    expect(alertSchema.safeParse({ productId: 7, kind: "target", notifyPush: false, notifyEmail: true }).success).toBe(false);
    expect(alertSchema.safeParse({ productId: 7, kind: "sale", targetPrice: 5, notifyPush: false, notifyEmail: true }).success).toBe(false);
    expect(alertSchema.safeParse({ productId: 7, targetPrice: 10, notifyPush: false, notifyEmail: false }).success).toBe(false);
    expect(alertSchema.safeParse({ productId: 7, targetPrice: 0, notifyPush: true, notifyEmail: false }).success).toBe(false);
    expect(alertSchema.safeParse({ productId: -1, targetPrice: 5, notifyPush: true, notifyEmail: false }).success).toBe(false);
  });

  it("price input accepts the Romanian decimal comma and displayed prices", () => {
    expect(parsePriceInput("1.299,5")).toBe(1299.5);
    expect(parsePriceInput("1.234,50 lei")).toBe(1234.5); // copied from the page
    expect(parsePriceInput("1 234,50 lei")).toBe(1234.5);
    expect(parsePriceInput("12.345.678,9")).toBe(12345678.9);
    expect(parsePriceInput("1.299")).toBe(1299);
    expect(parsePriceInput("1,234.56")).toBe(1234.56);
    expect(parsePriceInput("RON")).toBeNull();
    expect(parsePriceInput("12,345")).toBeNull(); // ambiguous
    expect(parsePriceInput("1.23.456")).toBeNull();
    expect(parsePriceInput("1.234.5")).toBeNull();
    expect(parsePriceInput("1,234,56")).toBeNull();
    expect(parsePriceInput("1299,50")).toBe(1299.5);
    expect(parsePriceInput("1299.5 lei")).toBe(1299.5);
    expect(parsePriceInput("0")).toBeNull();
    expect(parsePriceInput("-5")).toBeNull();
    expect(parsePriceInput("abc")).toBeNull();
  });

  it("push subscription must be https", () => {
    const keys = { p256dh: "x".repeat(87), auth: "y".repeat(22) };
    expect(pushSubscriptionSchema.safeParse({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys }).success).toBe(true);
    expect(pushSubscriptionSchema.safeParse({ endpoint: "http://evil.test/x", keys }).success).toBe(false);
  });

  it("review and report", () => {
    expect(reviewSchema.safeParse({ merchantId: 1, rating: 5, title: "", body: "short" }).success).toBe(false);
    const ok = reviewSchema.parse({ merchantId: 1, rating: 4, title: "  ", body: "A long enough review body text." });
    expect(ok.title).toBeNull();
    expect(reviewSchema.safeParse({ merchantId: 1, rating: 6, title: "", body: "x".repeat(30) }).success).toBe(false);
    expect(reportSchema.safeParse({ reviewId: 3, reason: "fake", details: "" }).success).toBe(true);
    expect(reportSchema.safeParse({ reviewId: 3, reason: "boring", details: "" }).success).toBe(false);
  });

  it("safe redirect after sign-in", () => {
    expect(safeNextPath("/ro/p/telefon-x", "ro")).toBe("/ro/p/telefon-x");
    expect(safeNextPath("/en/cont/alerte?alert=3", "en")).toBe("/en/cont/alerte?alert=3");
    expect(safeNextPath("//evil.test", "ro")).toBe("/ro/cont");
    expect(safeNextPath("https://evil.test", "ro")).toBe("/ro/cont");
    expect(safeNextPath("/ro\\evil", "ro")).toBe("/ro/cont");
    expect(safeNextPath("/admin", "en")).toBe("/en/cont");
    expect(safeNextPath(undefined, "en")).toBe("/en/cont");
    expect(loginHref("/en/p/x")).toBe("/en/autentificare?next=%2Fen%2Fp%2Fx");
  });

  it("deletion needs the account email", () => {
    expect(deletionConfirmed(" ANA@example.ro ", "ana@example.ro")).toBe(true);
    expect(deletionConfirmed("ana@example.r", "ana@example.ro")).toBe(false);
    expect(deletionConfirmed("", null)).toBe(false);
  });
});

describe("GDPR export shaping", () => {
  const input: ExportInput = {
    user: { id: "u1", email: "ana@example.ro", created_at: "2026-11-01T00:00:00Z" },
    profile: { display_name: "Ana", locale: "ro", email_alerts: true, alert_email_digest: false, created_at: "x", updated_at: "y" },
    favorites: [{ created_at: "2026-11-02T00:00:00Z", product: [{ slug: "p1", title: "Produs 1" }] }],
    alerts: [
      {
        target_price: "99.90",
        notify_push: true,
        notify_email: false,
        is_active: true,
        last_notified_at: null,
        last_notified_price: null,
        created_at: "c",
        updated_at: "u",
        product: { slug: "p1", title: "Produs 1" },
      },
    ],
    history: [{ viewed_at: "v", product: null }],
    reviews: [
      {
        rating: 5,
        title: null,
        body: "Foarte bine",
        status: "pending",
        moderation_reason: null,
        created_at: "c",
        updated_at: "u",
        merchant: { slug: "m1", name: "Magazin" },
      },
    ],
    reports: [],
    pushSubscriptions: [{ endpoint: "https://fcm.googleapis.com/fcm/send/SECRET-TOKEN", created_at: "c", last_used_at: null }],
  };

  it("contains every category, numbers as numbers, no push keys or endpoint tokens", () => {
    const out = shapeExport(input, NOW);
    expect(out.format_version).toBe(1);
    expect(out.generated_at).toBe(NOW.toISOString());
    expect(out.account.email).toBe("ana@example.ro");
    expect(out.favorites[0].product).toEqual({ slug: "p1", title: "Produs 1" });
    expect(out.price_alerts[0].target_price).toBe(99.9);
    expect(out.view_history[0].product).toBeNull();
    expect(out.reviews[0].merchant).toEqual({ slug: "m1", name: "Magazin" });
    expect(out.push_subscriptions[0].push_service).toBe("https://fcm.googleapis.com");
    expect(JSON.stringify(out)).not.toContain("SECRET-TOKEN");
    expect(exportFileName(NOW)).toBe("pretzuri-export-2026-11-25.json");
  });
});

describe("server auth fetch", () => {
  it("rewrites only the public Supabase origin", () => {
    const from = "https://api-dev.pretzuri.ro";
    expect(rewriteOrigin(`${from}/auth/v1/user`, from, "http://api-gw:8000")).toBe("http://api-gw:8000/auth/v1/user");
    expect(rewriteOrigin(`${from}.evil.test/x`, from, "http://api-gw:8000")).toBe(`${from}.evil.test/x`);
    expect(rewriteOrigin("https://other.test/a", from, "http://api-gw:8000")).toBe("https://other.test/a");
  });
});

describe("alerts-dispatch texts", () => {
  const row = {
    outbox_id: 1,
    alert_id: 42,
    locale: "ro",
    product_slug: "telefon-x",
    product_title: "Telefon <X>",
    merchant_name: "Magazin",
    price: 1299.5,
    target_price: 1300,
  };

  it("push payload: localized, relative product URL, per-alert tag", () => {
    const p = JSON.parse(pushPayload(row));
    expect(p.title).toBe("Alertă de preț");
    expect(p.url).toBe("/ro/p/telefon-x");
    expect(p.tag).toBe("alert-42");
    expect(p.body).toContain(formatLei(1299.5, "ro"));
    expect(JSON.parse(pushPayload({ ...row, locale: "en" })).title).toBe("Price alert");
  });

  it("variants: Omnibus-neutral texts (no 'reducere', no percentages), reference price, stock switch-off", () => {
    const drop = { ...row, kind: "drop" as const, ref_price: 1400 };
    const p = JSON.parse(pushPayload(drop));
    expect(p.title).toBe("Preț mai mic");
    expect(p.body).toContain(`înainte: ${formatLei(1400, "ro")}`);
    const m = emailMessage(drop, "https://x.test");
    expect(m.subject).toBe(`Preț mai mic: Telefon <X> costă acum ${formatLei(1299.5, "ro")}`);
    expect(m.text).toContain(`Înainte: ${formatLei(1400, "ro")}`);
    expect(m.text).not.toContain("Ținta ta");
    for (const s of [m.subject, m.text, p.body]) expect(s).not.toMatch(/reducer|%|discount/i);
    const stock = { ...row, kind: "stock" as const, ref_price: null, locale: "en" };
    expect(JSON.parse(pushPayload(stock)).title).toBe("Back in stock");
    const e = emailMessage(stock, "https://x.test");
    expect(e.subject).toBe(`Back in stock: Telefon <X>, from ${formatLei(1299.5, "en")}`);
    expect(e.text).toContain("switched itself off");
    expect(e.html).not.toContain("Your target");
    // Digest with mixed kinds: neutral subject and intro, a detail line per item.
    const d = digestMessage([{ ...row, outbox_id: 1 }, { ...drop, outbox_id: 2, alert_id: 43 }], "https://x.test");
    expect(d.subject).toBe("Alerte de preț: 2 noutăți");
    expect(d.text.startsWith("Rezumatul zilnic al alertelor tale:")).toBe(true);
    expect(d.text).toContain("Ținta ta:");
    expect(d.text).toContain("Înainte:");
    // All target: wording unchanged.
    expect(digestMessage([{ ...row, outbox_id: 1 }], "https://x.test").subject).toBe("Alerte de preț: un produs a ajuns la țintă");
  });

  it("digest: newest row per alert, one email listing all, escaped, per-item turn-off links", () => {
    const tok = "11111111-2222-4333-8444-555555555555";
    const rows = [
      { ...row, outbox_id: 5, alert_id: 42, price: 1290, unsubscribe_token: tok },
      { ...row, outbox_id: 9, alert_id: 42, price: 1250, unsubscribe_token: tok }, // later, lower: wins
      { ...row, outbox_id: 7, alert_id: 7, product_slug: "tv-y", product_title: "TV Y", price: 999, target_price: 1000 },
    ];
    const items = digestItems(rows);
    expect(items.map((r) => [r.alert_id, r.outbox_id])).toEqual([
      [7, 7],
      [42, 9],
    ]);
    const m = digestMessage(items, "https://dev.pretzuri.ro/");
    expect(m.subject).toBe("Alerte de preț: 2 produse au ajuns la țintă");
    expect(m.text).toContain("https://dev.pretzuri.ro/ro/p/tv-y");
    expect(m.text).toContain(formatLei(1250, "ro"));
    expect(m.text).not.toContain(formatLei(1290, "ro"));
    expect(m.text).toContain(`/ro/alerte/dezabonare?t=${tok}`);
    expect(m.unsubscribeUrl).toBe("https://dev.pretzuri.ro/ro/cont/alerte");
    expect(m.html).toContain("Telefon &lt;X&gt;");
    expect(m.html).not.toContain("Telefon <X>");
    const en = digestMessage(items.map((r) => ({ ...r, locale: "en" })), "https://x.test");
    expect(en.subject).toBe("Price alerts: 2 products reached their target");
    const many = digestMessage(
      Array.from({ length: 21 }, (_, i) => ({ ...row, alert_id: i, outbox_id: i })),
      "https://x.test",
    );
    expect(many.subject).toBe("Alerte de preț: 21 de produse au ajuns la țintă");
    const sized = (n: number) => digestMessage(Array.from({ length: n }, (_, i) => ({ ...row, alert_id: i, outbox_id: i })), "https://x.test").subject;
    expect(sized(19)).toBe("Alerte de preț: 19 produse au ajuns la țintă");
    expect(sized(101)).toBe("Alerte de preț: 101 produse au ajuns la țintă");
    expect(sized(120)).toBe("Alerte de preț: 120 de produse au ajuns la țintă");
    expect(m.text).toContain("Rezumatul zilnic");
    const notDaily = digestMessage(items, "https://x.test", false);
    expect(notDaily.text).not.toContain("zilnic");
    expect(notDaily.text).not.toContain("o dată pe zi");
  });

  it("email: product link, manage/unsubscribe link, escaped HTML", () => {
    const m = emailMessage({ ...row, locale: "en" }, "https://dev.pretzuri.ro/");
    expect(m.subject).toContain("Telefon <X>");
    expect(m.text).toContain("https://dev.pretzuri.ro/en/p/telefon-x");
    expect(m.unsubscribeUrl).toBe("https://dev.pretzuri.ro/en/cont/alerte?alert=42");
    expect(m.html).toContain("Telefon &lt;X&gt;");
    expect(m.html).not.toContain("Telefon <X>");
    expect(emailMessage(row, "https://x.test").subject).toMatch(/^Alertă de preț/);
  });

  it("email: one-click unsubscribe with a token (RFC 8058), account link as fallback", () => {
    const tok = "0b9f6a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b";
    const m = emailMessage({ ...row, unsubscribe_token: tok }, "https://dev.pretzuri.ro/");
    expect(m.oneClickUrl).toBe(`https://dev.pretzuri.ro/api/alerts/unsubscribe?t=${tok}&l=ro`);
    expect(m.unsubscribeUrl).toBe(`https://dev.pretzuri.ro/ro/alerte/dezabonare?t=${tok}`);
    expect(m.text).toContain("Oprește această alertă: https://dev.pretzuri.ro/ro/alerte/dezabonare?t=");
    expect(m.text).toContain("https://dev.pretzuri.ro/ro/cont/alerte?alert=42");
    expect(m.html).toContain(`/ro/alerte/dezabonare?t=${tok}`);
    // Bad or missing token: no one-click header, the account page stays the way out.
    expect(emailMessage({ ...row, unsubscribe_token: "x'><script>" }, "https://x.test").oneClickUrl).toBeNull();
    expect(emailMessage(row, "https://x.test").unsubscribeUrl).toBe("https://x.test/ro/cont/alerte?alert=42");
  });

  it("unsubscribe token and one-click body parsing", () => {
    expect(parseUnsubscribeToken(" 0B9F6A52-1C3D-4E5F-8A9B-0C1D2E3F4A5B ")).toBe("0b9f6a52-1c3d-4e5f-8a9b-0c1d2e3f4a5b");
    expect(parseUnsubscribeToken("42")).toBeNull();
    expect(parseUnsubscribeToken(undefined)).toBeNull();
    expect(isOneClickBody("List-Unsubscribe=One-Click")).toBe(true);
    expect(isOneClickBody("")).toBe(false);
    expect(isOneClickBody("List-Unsubscribe=Other")).toBe(false);
  });

  it("guards", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/a")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://evil.test/fcm.googleapis.com")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
  });
});

describe("alert price format matches the web app", () => {
  it("formatLei equals formatPrice in both locales", () => {
    for (const v of [0, 9.5, 110, 1299.5, 24999.99]) {
      expect(formatLei(v, "ro")).toBe(formatPrice(v, "ro"));
      expect(formatLei(v, "en")).toBe(formatPrice(v, "en"));
    }
  });
});

describe("scheduled job health email", () => {
  const row = (o: Partial<Parameters<typeof jobHealthMessage>[0][number]>) => ({
    id: 1, jobname: "pretzuri_refresh_price_drops", state: "bad" as const, detail: "failed",
    message: "ERROR: boom\nCONTEXT: x", created_at: "2026-12-09T00:00:00Z", ...o,
  });
  it("one red job: short name, reason, no raw error text, dashboard link", () => {
    const m = jobHealthMessage([row({})], "https://example.test/");
    expect(m.subject).toBe("Pretzuri: sarcina programată refresh_price_drops are probleme");
    expect(m.text).toContain("- refresh_price_drops: ultima rulare a eșuat (textul erorii: în panoul de administrare)");
    expect(m.text).not.toContain("boom");
    expect(m.text).toContain("https://example.test/ro/admin");
  });
  it("several red, late without message, recoveries", () => {
    const m = jobHealthMessage(
      [
        row({}),
        row({ id: 2, jobname: "pretzuri_enqueue_feeds", detail: "late", message: null }),
        row({ id: 3, jobname: "pretzuri_price_alerts", state: "ok", detail: "recovered", message: null }),
      ],
      "x",
    );
    expect(m.subject).toBe("Pretzuri: 2 sarcini programate au probleme");
    expect(m.text).toContain("- enqueue_feeds: nu a mai rulat la timp");
    expect(m.text).toContain("Sarcini care și-au revenit:\n- price_alerts: și-a revenit");
    expect(jobHealthMessage([row({ state: "ok", detail: "removed", message: null })], "x").subject).toBe(
      "Pretzuri: sarcina programată refresh_price_drops și-a revenit",
    );
  });
  it("red then recovered in one batch: only the newest state of the job is reported", () => {
    const m = jobHealthMessage([row({ id: 7, state: "ok", detail: "recovered", message: null }), row({ id: 5 })], "x");
    expect(m.subject).toBe("Pretzuri: sarcina programată refresh_price_drops și-a revenit");
    expect(m.text).not.toContain("cu probleme");
  });
});

describe("feed health email", () => {
  const row = (o: Partial<Parameters<typeof feedHealthMessage>[0][number]>) => ({
    id: 1, feed_source_id: 5, feed_name: "Principal", merchant_name: "Shop A", state: "bad" as const,
    detail: "failed", created_at: "2026-12-08T10:00:00Z", ...o,
  });
  it("one red feed: names it, translates the flags, links the feed page", () => {
    const m = feedHealthMessage([row({ detail: "failed,late" })], "https://example.test/");
    expect(m.subject).toBe("Pretzuri: feedul Shop A · Principal are probleme");
    expect(m.text).toContain("Feeduri cu probleme:");
    expect(m.text).toContain("Shop A · Principal: ultimul import a eșuat; importul întârzie");
    expect(m.text).toContain("https://example.test/ro/admin/feeds/5");
    expect(m.text).not.toContain("și-au revenit:");
  });
  it("red feeds lead the subject; recoveries listed separately; unknown flags pass through", () => {
    const m = feedHealthMessage(
      [row({ id: 1 }), row({ id: 2, feed_source_id: 6, detail: "weird" }), row({ id: 3, state: "ok", detail: "recovered" })],
      "https://example.test",
    );
    expect(m.subject).toBe("Pretzuri: 2 feeduri au probleme");
    expect(m.text).toContain("Principal: weird");
    expect(m.text).toContain("Feeduri care și-au revenit:\n- Shop A · Principal: și-a revenit");
    expect(feedHealthMessage([row({ merchant_name: "Evil\r\nBcc: x" })], "x").subject).toBe(
      "Pretzuri: feedul Evil Bcc: x · Principal are probleme",
    );
  });
  it("recoveries only", () => {
    expect(feedHealthMessage([row({ state: "ok", detail: "inactive" })], "x").subject).toBe(
      "Pretzuri: feedul Shop A · Principal și-a revenit",
    );
    expect(feedHealthMessage([row({ state: "ok", detail: "recovered" }), row({ id: 2, state: "ok", detail: "recovered" })], "x").subject).toBe(
      "Pretzuri: 2 feeduri și-au revenit",
    );
  });
});

describe("contact notification email", () => {
  it("lists ids and categories with the admin link and no requester data", () => {
    const m = contactNotifyMessage(
      [
        { id: 7, category: "gdpr", created_at: "2026-12-04T10:00:00Z" },
        { id: 8, category: "weird", created_at: "2026-12-04T11:30:00Z" },
      ],
      "https://example.test/",
    );
    expect(m.subject).toBe("Pretzuri: 2 cereri de contact noi");
    expect(m.text).toContain("#7 · GDPR · 04.12.2026, 12:00");
    expect(m.text).toContain("#8 · weird");
    expect(m.text).toContain("https://example.test/ro/admin/contact");
    expect(contactNotifyMessage([{ id: 1, category: "other", created_at: "2026-12-04T10:00:00Z" }], "x").subject).toBe(
      "Pretzuri: o cerere de contact nouă",
    );
  });
});

describe("DSA notification emails", () => {
  const base = {
    id: 9,
    locale: "ro",
    merchant_name: "Shop <X>",
    reason: "fake",
    outcome: null,
    decision: null,
    report_id: 41,
    created_at: "2026-12-06T10:00:00Z",
  } as const;

  it("receipt: reference, shop, reason label, no decision", () => {
    const m = noticeMessage({ ...base, kind: "dsa_receipt" }, "https://dev.pretzuri.ro/");
    expect(m.subject).toBe("Am primit raportarea ta #41");
    expect(m.text).toContain("magazinului Shop <X>");
    expect(m.text).toContain("recenzie falsă sau înșelătoare");
    expect(m.text).toContain("06.12.2026");
    expect(m.text).not.toContain("Motivare");
  });

  it("decision to the reporter: outcome, reasons, redress, English", () => {
    const m = noticeMessage(
      { ...base, kind: "dsa_decision", outcome: "dismissed", decision: "No breach found.", locale: "en" },
      "https://x.test",
    );
    expect(m.subject).toBe("Decision on your report #41");
    expect(m.text).toContain("we kept the review");
    expect(m.text).toContain("Reasons: No breach found.");
    expect(m.text).toContain("https://x.test/en/contact");
    expect(m.text).toContain("DSA art. 21");
    const a = noticeMessage(
      { ...base, kind: "dsa_decision", outcome: "actioned", decision: "Fals.", review_removed: true },
      "https://x.test",
    );
    expect(a.text).toContain("am eliminat recenzia");
    expect(a.text).toContain("Motivare: Fals.");
    const kept = noticeMessage({ ...base, kind: "dsa_decision", outcome: "actioned", decision: "Fals." }, "https://x.test");
    expect(kept.text).toContain("recenzia nu a fost eliminată");
    // Feed-supplied shop names cannot break the subject line.
    const evil = noticeMessage({ ...base, kind: "dsa_receipt", merchant_name: "Evil\r\nBcc: x@y" }, "https://x.test");
    expect(evil.subject).not.toMatch(/[\r\n]/);
    expect(evil.text).toContain("Evil Bcc: x@y");
  });

  it("statement of reasons to the author: removed vs rejected, ground and redress", () => {
    const r = noticeMessage(
      { ...base, kind: "review_decision", report_id: null, reason: null, outcome: "removed", decision: "Date personale." },
      "https://x.test",
    );
    expect(r.subject).toBe("Recenzia ta pentru Shop <X> a fost eliminată");
    expect(r.text).toContain("Motivare: Date personale.");
    expect(r.text).toContain("https://x.test/ro/termeni");
    expect(r.text).toContain("#N9");
    expect(r.text).toContain("verificării noastre, nu unei raportări");
    expect(r.text).toContain("permanent, pentru toți vizitatorii");
    const viaNotice = noticeMessage(
      { ...base, kind: "review_decision", reason: "illegal", outcome: "removed", decision: "Ilegal.", via_notice: true },
      "https://x.test",
    );
    expect(viaNotice.text).toContain("a urmat unei raportări făcute de un alt utilizator (motiv indicat: conținut ilegal)");
    expect(viaNotice.text).toContain("Temei: conținut ilegal");
    const j = noticeMessage({ ...base, kind: "review_decision", outcome: "rejected", locale: "en" }, "https://x.test");
    expect(j.subject).toBe("Your review of Shop <X> was not published");
    expect(j.text).not.toMatch(/\n\n\n/);
  });
});
