import "@/lib/zod-setup";
import { z } from "zod";

/** Form validation for accounts, alerts and reviews (server actions validate again; the DB has its own checks). */

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const otpSchema = z.string().trim().regex(/^\d{6}$/);
/** GoTrue minimum is 10 (GOTRUE_PASSWORD_MIN_LENGTH); bcrypt reads at most 72 bytes. */
export const passwordSchema = z
  .string()
  .min(10)
  .refine((s) => new TextEncoder().encode(s).length <= 72);
export const localeSchema = z.enum(["ro", "en"]);

export const profileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(40)
    .transform((s) => (s === "" ? null : s)),
  locale: localeSchema,
  emailAlerts: z.boolean(),
  // Optional for older clients: missing = unchanged.
  alertDigest: z.boolean().optional(),
});

export const productIdSchema = z.coerce.number().int().positive();

export const alertSchema = z
  .object({
    productId: productIdSchema,
    kind: z.enum(["target", "drop", "stock"]).default("target"),
    // Required for "target" only; for "drop" / "stock" the database computes reference and threshold (0051).
    targetPrice: z.coerce
      .number()
      .positive()
      .max(10_000_000)
      .transform((n) => Math.round(n * 100) / 100)
      .optional(),
    notifyPush: z.boolean(),
    notifyEmail: z.boolean(),
  })
  .refine((a) => a.notifyPush || a.notifyEmail, { path: ["notifyEmail"], message: "channel" })
  .refine((a) => a.kind !== "target" || a.targetPrice !== undefined, { path: ["targetPrice"], message: "target" });

/**
 * Accepts "123,45" and "123.45" (Romanian decimal comma), and prices with thousands separators as we display them:
 * "1.234,56 lei" (ro) or "1,234.56" (en, decimals required). Ambiguous input such as "12,345" stays invalid.
 */
export function parsePriceInput(raw: string): number | null {
  let s = raw.replace(/\s/g, "").replace(/(lei|ron)$/i, "");
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/))) {
    s = m[1].replace(/\./g, "") + (m[2] ? `.${m[2]}` : "");
  } else if ((m = s.match(/^(\d{1,3}(?:,\d{3})+)\.(\d{1,2})$/))) {
    s = `${m[1].replace(/,/g, "")}.${m[2]}`;
  } else if (/^\d{1,8}([.,]\d{1,2})?$/.test(s)) {
    s = s.replace(",", ".");
  } else {
    return null;
  }
  const n = Number(s);
  return n > 0 ? n : null;
}

export const pushSubscriptionSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(16).max(200), auth: z.string().min(8).max(100) }),
});

export const reviewSchema = z.object({
  merchantId: z.coerce.number().int().positive(),
  rating: z.coerce.number().int().min(1).max(5),
  title: z
    .string()
    .trim()
    .max(120)
    .transform((s) => (s === "" ? null : s)),
  body: z.string().trim().min(20).max(4000),
});

export const REPORT_REASONS = ["illegal", "fake", "offensive", "personal_data", "spam", "other"] as const;
export const reportSchema = z.object({
  reviewId: z.coerce.number().int().positive(),
  reason: z.enum(REPORT_REASONS),
  details: z
    .string()
    .trim()
    .max(2000)
    .transform((s) => (s === "" ? null : s)),
});

/**
 * Where to go after signing in: only same-site paths under a locale (no protocol-relative or absolute URLs,
 * no backslashes). Falls back to the account page.
 */
export function safeNextPath(raw: unknown, locale: "ro" | "en"): string {
  const fallback = `/${locale}/cont`;
  if (typeof raw !== "string" || raw.length > 500) return fallback;
  if (!/^\/(ro|en)(\/|$|\?)/.test(raw)) return fallback;
  if (raw.startsWith("//") || raw.includes("\\") || /[\u0000-\u001f]/.test(raw)) return fallback;
  return raw;
}

/** Typed confirmation for account deletion: the account email, case-insensitive. */
export function deletionConfirmed(typed: string, email: string | null): boolean {
  return !!email && typed.trim().toLowerCase() === email.trim().toLowerCase();
}
