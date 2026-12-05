"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { submitContact, type ContactResult } from "@/lib/contact/actions";
import { CONTACT_CATEGORIES, REASON_MAX, REASON_MIN, type ContactCategory } from "@/lib/contact/schema";
import { BTN, INPUT } from "@/components/account/ui";

type Err = Extract<ContactResult, { ok: false }>["error"];

/** Contact form: the only public way to reach the operator (no name/address/email published). */
export function ContactForm({ initialCategory }: { initialCategory: ContactCategory }) {
  const t = useTranslations("Contact");
  const locale = useLocale() === "en" ? "en" : "ro";
  const [category, setCategory] = useState<ContactCategory>(initialCategory);
  const [error, setError] = useState<Err | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, start] = useTransition();

  if (sent) {
    return (
      <p role="status" className="rounded-xl border border-border-subtle bg-surface p-4">
        {t("sent")}
      </p>
    );
  }

  return (
    <form
      className="flex max-w-xl flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const s = (k: string) => String(f.get(k) ?? "");
        start(async () => {
          setError(null);
          const r = await submitContact({
            category,
            name: s("name"),
            email: s("email"),
            reason: s("reason"),
            url: s("url"),
            locale,
            website: s("website"),
          });
          if (r.ok) setSent(true);
          else setError(r.error);
        });
      }}
    >
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("category")}</span>
        <select
          name="category"
          value={category}
          onChange={(e) => setCategory(e.target.value as ContactCategory)}
          className={INPUT}
          required
        >
          {CONTACT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`cat_${c}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("name")}</span>
        <input name="name" required minLength={2} maxLength={120} autoComplete="name" className={INPUT} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("email")}</span>
        <input name="email" type="email" required maxLength={254} autoComplete="email" className={INPUT} />
        <span className="text-sm text-muted">{t("emailHint")}</span>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("reason")}</span>
        <textarea name="reason" required minLength={REASON_MIN} maxLength={REASON_MAX} rows={6} className={INPUT} />
        <span className="text-sm text-muted">{t(category === "operator_data" ? "reasonHintOperator" : "reasonHint", { min: REASON_MIN })}</span>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">{t("url")}</span>
        <input name="url" type="url" maxLength={500} placeholder="https://" className={INPUT} />
        <span className="text-sm text-muted">{t("urlHint")}</span>
      </label>
      {/* Honeypot for bots: hidden from people and assistive technology. */}
      <div aria-hidden="true" className="hidden">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <p className="text-sm text-muted">{t("privacy")}</p>
      <button type="submit" disabled={pending} className={`${BTN} self-start`}>
        {t("send")}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-price-drop">
          {t(`error_${error}`)}
        </p>
      ) : null}
    </form>
  );
}
