"use server";

import { createClient } from "@/lib/supabase/server";
import { contactSchema, type ContactInput } from "./schema";

export type ContactResult = { ok: true } | { ok: false; error: "invalid" | "rate_limited" | "server" };

/** Public contact form (no account needed). Insert only through the rate-limited SECURITY DEFINER RPC. */
export async function submitContact(input: ContactInput): Promise<ContactResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  // Honeypot filled: pretend success, store nothing.
  if (parsed.data.website) return { ok: true };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_contact_request", {
    p_category: parsed.data.category,
    p_name: parsed.data.name,
    p_email: parsed.data.email,
    p_reason: parsed.data.reason,
    ...(parsed.data.url ? { p_url: parsed.data.url } : {}),
    p_locale: parsed.data.locale,
  });
  if (error) {
    if (error.code === "P0429") return { ok: false, error: "rate_limited" };
    if (error.code === "23514") return { ok: false, error: "invalid" };
    console.error("[contact]", error.code);
    return { ok: false, error: "server" };
  }
  return { ok: true };
}
