"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { installMode, type InstallMode } from "@/lib/pwa/install";

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * "Install the app" offer in the footer: the browser's own install dialog where it exists (Chromium:
 * beforeinstallprompt), a short "Share -> Add to Home Screen" hint on iOS Safari, nothing when already installed.
 */
export function InstallPrompt() {
  const t = useTranslations("Pwa");
  const [mode, setMode] = useState<InstallMode>("none");
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showHint, setShowHint] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const initial = installMode({ userAgent: navigator.userAgent, standalone, canPrompt: false });
    if (initial !== "none") setMode(initial); // eslint-disable-line react-hooks/set-state-in-effect -- browser-only facts
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setMode(installMode({ userAgent: navigator.userAgent, standalone, canPrompt: true }));
    };
    const onInstalled = () => {
      setDeferred(null);
      setMode("none");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (mode === "none") return null;
  if (mode === "prompt") {
    return (
      <button
        type="button"
        className="self-start rounded-lg border border-border px-3 py-1 font-medium text-text hover:border-accent"
        onClick={async () => {
          if (!deferred) return;
          await deferred.prompt();
          await deferred.userChoice.catch(() => null);
          setDeferred(null);
          setMode("none");
        }}
      >
        {t("install")}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-expanded={showHint}
        className="self-start rounded-lg border border-border px-3 py-1 font-medium text-text hover:border-accent"
        onClick={() => setShowHint((v) => !v)}
      >
        {t("install")}
      </button>
      {showHint ? <p>{t("iosHint")}</p> : null}
    </div>
  );
}
