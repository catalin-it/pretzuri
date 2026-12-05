import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { type AuthView, LoginForm } from "@/components/account/login-form";
import { getSessionUser } from "@/lib/auth/session";
import { safeNextPath } from "@/lib/account/schemas";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[]; mod?: string | string[] }>;
};

// ?mod=cont-nou | resetare | cod opens that view directly (links from the header, emails, the account page).
const VIEWS: Record<string, AuthView> = { "cont-nou": "signup", resetare: "reset", cod: "code" };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const next = safeNextPath(Array.isArray(sp.next) ? sp.next[0] : sp.next, locale === "en" ? "en" : "ro");
  if (await getSessionUser()) redirect(next);
  const t = await getTranslations("Auth");
  const mod = Array.isArray(sp.mod) ? sp.mod[0] : sp.mod;
  return (
    <section className="flex flex-col gap-4">
      <LoginForm next={next} initialView={(mod && VIEWS[mod]) || "password"} />
      <p className="max-w-prose text-xs text-muted">{t("privacyNote")}</p>
    </section>
  );
}
