"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { type ActionError, deleteAlert, saveAlert, savePushSubscription } from "@/lib/account/actions";
import { parsePriceInput } from "@/lib/account/schemas";
import { formatPrice } from "@/lib/format";
import { setupPush } from "@/lib/pwa/push-subscribe";
import { BTN, BTN_SECONDARY, ErrorText, INPUT } from "./ui";

type Kind = "target" | "drop" | "stock";

export type AlertInitial = {
  id: number;
  kind: Kind;
  ref_price: number | null;
  target_price: number;
  notify_push: boolean;
  notify_email: boolean;
  is_active: boolean;
} | null;

/** Create / edit / delete the price alert of one product (product page). */
export function AlertForm({
  productId,
  currentPrice,
  suggested,
  initial,
  autoOpen = false,
}: {
  productId: number;
  currentPrice: number | null;
  suggested: number | null;
  initial: AlertInitial;
  /** Start with the form open (link from the favorites page). */
  autoOpen?: boolean;
}) {
  const t = useTranslations("Alerts");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [open, setOpen] = useState(autoOpen);
  // "Any drop" needs a current price; "back in stock" only makes sense without one (the database enforces both).
  const kinds: Kind[] = currentPrice !== null ? ["target", "drop"] : ["target", "stock"];
  if (initial && !kinds.includes(initial.kind)) kinds.push(initial.kind);
  const [kind, setKind] = useState<Kind>(initial?.kind ?? "target");
  const [price, setPrice] = useState(
    initial && initial.kind === "target" ? String(initial.target_price) : suggested !== null ? String(suggested) : "",
  );
  const [push, setPush] = useState(initial?.notify_push ?? false);
  const [email, setEmail] = useState(initial?.notify_email ?? true);
  const [error, setError] = useState<ActionError | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const save = () =>
    start(async () => {
      setError(null);
      setInfo(null);
      const target = kind === "target" ? parsePriceInput(price) : null;
      if ((kind === "target" && target === null) || (!push && !email)) {
        setError("invalid");
        return;
      }
      let usePush = push;
      if (push) {
        const r = await setupPush(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
        if (r.ok) {
          const s = await savePushSubscription(r.subscription);
          if (!s.ok) usePush = false;
        } else usePush = false;
        if (!usePush) {
          setInfo(r.ok ? t("pushFailed") : t(`push_${r.reason}`));
          if (!email) {
            setPush(false);
            return;
          }
          setPush(false);
        }
      }
      const res = await saveAlert({
        productId,
        kind,
        targetPrice: target ?? undefined,
        notifyPush: usePush,
        notifyEmail: email,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setOpen(false);
      router.refresh();
    });

  const remove = () =>
    start(async () => {
      if (!initial) return;
      const r = await deleteAlert({ alertId: initial.id });
      if (r.ok) {
        setOpen(false);
        router.refresh();
      } else setError(r.error);
    });

  if (!open) {
    return (
      <div className="flex flex-col gap-1">
        <button type="button" className={BTN} onClick={() => setOpen(true)} aria-expanded={false}>
          <span aria-hidden="true">🔔 </span>
          {initial ? t("editButton") : currentPrice === null ? t("createButtonStock") : t("createButton")}
        </button>
        {initial ? (
          <span className="text-xs text-muted">
            {!initial.is_active
              ? t("pausedSummary")
              : initial.kind === "stock"
                ? t("activeSummaryStock")
                : initial.kind === "drop"
                  ? t("activeSummaryDrop", { price: formatPrice(initial.ref_price ?? initial.target_price, locale) })
                  : t("activeSummary", { price: formatPrice(initial.target_price, locale) })}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <form
      className="flex w-full max-w-sm flex-col gap-3 rounded-xl border border-border-subtle p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="font-semibold">{initial ? t("editTitle") : t("createTitle")}</p>
      {currentPrice !== null ? <p className="text-sm text-muted">{t("currentPrice", { price: formatPrice(currentPrice, locale) })}</p> : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t("kindLegend")}</legend>
        {kinds.map((k) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="alert-kind"
              value={k}
              checked={kind === k}
              onChange={() => setKind(k)}
              className="h-4 w-4 accent-accent"
            />
            {t(`kind_${k}`)}
          </label>
        ))}
      </fieldset>
      {kind === "target" ? (
        <label className="flex flex-col gap-1">
          <span className="text-sm font-medium">{t("targetPrice")}</span>
          <input inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} className={INPUT} />
          <span className="text-xs text-muted">{t("targetHint")}</span>
        </label>
      ) : kind === "drop" ? (
        <p className="text-xs text-muted">
          {t("kind_dropHint", { price: currentPrice !== null ? formatPrice(currentPrice, locale) : "—" })}
        </p>
      ) : (
        <p className="text-xs text-muted">{t("kind_stockHint")}</p>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium">{t("channels")}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="h-4 w-4 accent-accent" />
          {t("channelEmail")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={push} onChange={(e) => setPush(e.target.checked)} className="h-4 w-4 accent-accent" />
          {t("channelPush")}
        </label>
        {push ? <span className="text-xs text-muted">{t("pushHint")}</span> : null}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={pending} className={BTN}>
          {t("save")}
        </button>
        <button type="button" onClick={() => setOpen(false)} className={BTN_SECONDARY}>
          {t("cancel")}
        </button>
        {initial ? (
          <button type="button" disabled={pending} onClick={remove} className={BTN_SECONDARY}>
            {t("delete")}
          </button>
        ) : null}
      </div>
      {info ? (
        <p role="status" className="text-sm">
          {info}
        </p>
      ) : null}
      <ErrorText error={error} />
    </form>
  );
}
