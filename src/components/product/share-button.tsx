"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";

/**
 * Share the product page: the system share sheet (Web Share API) where available, otherwise copy the link.
 * No third-party scripts and no tracking parameters. Hidden until hydrated (it needs JavaScript).
 */
const noopSubscribe = () => () => {};

export function ShareButton({ url, title }: { url: string; title: string }) {
  const t = useTranslations("Share");
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [status, setStatus] = useState<"" | "copied" | "failed">("");
  if (!ready) return null;

  async function share() {
    setStatus("");
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === "AbortError") return; // the user closed the sheet
        // Otherwise fall back to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={share}
        className="rounded-lg border border-border px-4 py-2 font-semibold hover:bg-surface"
      >
        <span aria-hidden="true">↗ </span>
        {t("button")}
      </button>
      <p role="status" className="text-xs text-muted">
        {status === "copied" ? t("copied") : status === "failed" ? t("failed", { url }) : ""}
      </p>
    </div>
  );
}
