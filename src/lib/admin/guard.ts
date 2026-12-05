import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type AdminMfaState = "ok" | "challenge" | "enroll";
export type StaffRole = "admin" | "moderator";
export type AdminContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string; email: string | null };
  /** admin: everything; moderator: reviews, DSA notices, contact requests, dashboard (migration 0037). */
  role: StaffRole;
  /** "ok" = aal2 session; "challenge" = TOTP enrolled, code needed; "enroll" = no TOTP factor yet. */
  mfa: AdminMfaState;
};

/**
 * The staff member (admin or moderator) of this request, or null for anyone else (anonymous, normal users, invalid
 * sessions). The user is validated by GoTrue (getUser), the role by the DB (my_staff_role()). One call per request.
 */
export const getAdminContext = cache(async (): Promise<AdminContext | null> => {
  const store = await cookies();
  if (!store.getAll().some((c) => c.name.startsWith("sb-"))) return null;
  const supabase = await createClient();
  const { data: userData, error } = await supabase.auth.getUser();
  if (error || !userData.user) return null;
  const { data: role } = await supabase.rpc("my_staff_role");
  if (role !== "admin" && role !== "moderator") return null;
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const mfa: AdminMfaState =
    aal?.currentLevel === "aal2" ? "ok" : aal?.nextLevel === "aal2" ? "challenge" : "enroll";
  return { supabase, user: { id: userData.user.id, email: userData.user.email ?? null }, role, mfa };
});

/**
 * Page guards: 404 for anyone who is not staff (the admin area does not reveal itself), TOTP step-up page for staff
 * without an aal2 session. requireAdmin also sends moderators back to the admin home (admin-only page).
 */
export async function requireStaff(locale: string): Promise<AdminContext> {
  const ctx = await getAdminContext();
  if (!ctx) notFound();
  if (ctx.mfa !== "ok") redirect(`/${locale}/admin/mfa`);
  return ctx;
}

export async function requireAdmin(locale: string): Promise<AdminContext> {
  const ctx = await requireStaff(locale);
  if (ctx.role !== "admin") redirect(`/${locale}/admin`);
  return ctx;
}

/** Server action guards: same rules, but return null instead of rendering (the action answers "denied"). */
export async function requireStaffAction(): Promise<AdminContext | null> {
  const ctx = await getAdminContext();
  return ctx && ctx.mfa === "ok" ? ctx : null;
}

export async function requireAdminAction(): Promise<AdminContext | null> {
  const ctx = await requireStaffAction();
  return ctx?.role === "admin" ? ctx : null;
}
