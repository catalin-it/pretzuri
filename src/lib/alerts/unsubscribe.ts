import { z } from "zod";

/** Unsubscribe tokens are uuid v4 values from `price_alerts.unsubscribe_token` (migration 0038). */
export const unsubscribeToken = z.string().trim().toLowerCase().uuid();

export function parseUnsubscribeToken(raw: unknown): string | null {
  const r = unsubscribeToken.safeParse(raw);
  return r.success ? r.data : null;
}

/** RFC 8058: a one-click POST carries the form field `List-Unsubscribe=One-Click`. */
export function isOneClickBody(body: string): boolean {
  return new URLSearchParams(body).get("List-Unsubscribe") === "One-Click";
}
