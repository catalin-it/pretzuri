import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { localeAlternates } from "@/lib/seo";
import { ContactForm } from "@/components/contact/contact-form";
import { CONTACT_CATEGORIES, type ContactCategory } from "@/lib/contact/schema";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ subiect?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Contact" });
  return { title: t("title"), description: t("intro"), alternates: localeAlternates(locale, "/contact") };
}

export default async function ContactPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("Contact");
  const raw = (await searchParams).subiect;
  const wanted = typeof raw === "string" ? raw : "";
  const initial: ContactCategory = (CONTACT_CATEGORIES as readonly string[]).includes(wanted)
    ? (wanted as ContactCategory)
    : "operator_data";
  return (
    <article className="flex max-w-3xl flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="text-lg">{t("intro")}</p>
      <p>{t("operatorNote")}</p>
      <ContactForm initialCategory={initial} />
    </article>
  );
}
