import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { BTN } from "@/components/account/ui";
import { confirmUnsubscribe } from "@/lib/alerts/actions";
import { parseUnsubscribeToken } from "@/lib/alerts/unsubscribe";
import { catalogClient } from "@/lib/catalog/queries";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Unsubscribe" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

type Search = { t?: string | string[]; stare?: string | string[] };

/**
 * Landing page of the "turn off this alert" link in alert emails. Opening it changes nothing (mail scanners
 * prefetch links); the button does. No sign-in needed: the token only turns off its own alert.
 */
export default async function UnsubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Search>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Unsubscribe");
  const sp = await searchParams;
  const token = parseUnsubscribeToken(Array.isArray(sp.t) ? sp.t[0] : sp.t);
  const state = Array.isArray(sp.stare) ? sp.stare[0] : sp.stare;

  let product: string | null = null;
  let active = false;
  let failed = state === "error";
  if (token && state !== "done") {
    const { data, error } = await catalogClient().rpc("alert_unsubscribe_preview", { p_token: token });
    if (error) failed = true;
    else if (data?.[0]) {
      product = data[0].product_title;
      active = data[0].is_active;
    }
  }

  const form = (p: string, tok: string) => (
    <form action={confirmUnsubscribe} className="flex flex-col items-start gap-3">
      <p>{t("confirm", { product: p })}</p>
      <input type="hidden" name="t" value={tok} />
      <input type="hidden" name="locale" value={locale} />
      <button type="submit" className={BTN}>
        {t("button")}
      </button>
    </form>
  );

  let body: React.ReactNode;
  // "done" is only believed with a valid token (it comes from our own redirect after the RPC).
  if (state === "done" && token) body = <p role="status">{t("done")}</p>;
  else if (failed)
    body = (
      <>
        <p role="alert">{t("error")}</p>
        {token && product && active ? form(product, token) : null}
      </>
    );
  else if (!token || !product) body = <p role="alert">{t("invalid")}</p>;
  else if (!active) body = <p role="status">{t("alreadyOff", { product })}</p>;
  else body = form(product, token);

  return (
    <section className="flex max-w-lg flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      {body}
      <p className="text-sm text-muted">
        <Link href="/cont/alerte" className="underline">
          {t("manage")}
        </Link>
      </p>
    </section>
  );
}
