import { z } from "zod";

/** Contact form categories (kept in sync with the CHECK in migrations 0034, 0073). */
export const CONTACT_CATEGORIES = [
  "operator_data",
  "gdpr",
  "dsa_notice",
  "authority",
  "consumer",
  "security",
  "partnership",
  "other",
] as const;
export type ContactCategory = (typeof CONTACT_CATEGORIES)[number];

export const REASON_MIN = 20;
export const REASON_MAX = 3000;

export const contactSchema = z.object({
  category: z.enum(CONTACT_CATEGORIES),
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().max(254),
  // The reason is mandatory (founder decision): why the operator's data or an answer is needed.
  reason: z.string().trim().min(REASON_MIN).max(REASON_MAX),
  url: z
    .union([z.literal(""), z.url({ protocol: /^https?$/ }).max(500)])
    .optional()
    .transform((v) => v || null),
  locale: z.enum(["ro", "en"]).default("ro"),
  // Honeypot: real users never see or fill it.
  website: z.string().max(0).optional(),
});
export type ContactInput = z.input<typeof contactSchema>;
