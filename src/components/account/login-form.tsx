"use client";

import { useEffect, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { type ActionError, type CodePurpose, passwordSignIn, requestCode, verifyCode } from "@/lib/account/actions";
import { BTN, ErrorText, INPUT } from "./ui";

export type AuthView = "password" | "code" | "signup" | "reset";
const RESEND_SECONDS = 60;
const LINK = "text-sm font-medium text-accent-text underline underline-offset-2 hover:no-underline";

/**
 * Sign-in with password (default), sign-in with an email code, sign-up and password reset.
 * Sign-up and reset: email -> 6-digit code -> code + new password in ONE server call (verifyCode sets the password).
 */
export function LoginForm({ next, initialView = "password" }: { next: string; initialView?: AuthView }) {
  const t = useTranslations("Auth");
  const locale = useLocale();
  const [view, setView] = useState<AuthView>(initialView);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [terms, setTerms] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<ActionError | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const go = (v: AuthView) => {
    setView(v);
    setStep("email");
    setCode("");
    setPassword("");
    setConfirm("");
    setError(null);
  };
  const done = () => window.location.assign(next);
  const purpose: CodePurpose = view === "signup" ? "signup" : view === "reset" ? "reset" : "signin";
  const needsPassword = view === "signup" || view === "reset";

  const send = () =>
    start(async () => {
      setError(null);
      const r = await requestCode({ email, locale, purpose, acceptTerms: terms });
      if (r.ok) {
        setStep("code");
        setCooldown(RESEND_SECONDS);
      } else setError(r.error);
    });

  const verify = () =>
    start(async () => {
      setError(null);
      const r = await verifyCode(needsPassword ? { email, code, password, confirm } : { email, code });
      if (r.ok) done();
      else setError(r.error);
    });

  const signIn = () =>
    start(async () => {
      setError(null);
      const r = await passwordSignIn({ email, password });
      if (r.ok) done();
      else setError(r.error);
    });

  const emailField = (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{t("email")}</span>
      <input
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className={INPUT}
      />
    </label>
  );

  const passwordField = (kind: "current" | "new") => (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{kind === "current" ? t("password") : t("newPassword")}</span>
      <input
        type={showPw ? "text" : "password"}
        required
        minLength={kind === "new" ? 10 : undefined}
        autoComplete={kind === "current" ? "current-password" : "new-password"}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        className={INPUT}
      />
    </label>
  );

  const showToggle = (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} />
      {t("showPassword")}
    </label>
  );

  return (
    <div className="flex max-w-sm flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t(`title_${view}`)}</h1>
        <p className="text-muted">{t(`intro_${view}`)}</p>
      </div>

      {view === "password" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            signIn();
          }}
        >
          {emailField}
          {passwordField("current")}
          {showToggle}
          <button type="submit" disabled={pending} className={BTN}>
            {t("signIn")}
          </button>
        </form>
      ) : null}

      {view !== "password" && step === "email" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {emailField}
          {view === "signup" ? (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                required
                checked={terms}
                onChange={(e) => setTerms(e.target.checked)}
                className="mt-1"
              />
              <span>
                {t.rich("acceptTerms", {
                  terms: (c) => (
                    <Link href="/termeni" className="underline" target="_blank">
                      {c}
                    </Link>
                  ),
                  privacy: (c) => (
                    <Link href="/confidentialitate" className="underline" target="_blank">
                      {c}
                    </Link>
                  ),
                })}
              </span>
            </label>
          ) : null}
          <p className="text-sm text-muted">{t("codeHint")}</p>
          <button type="submit" disabled={pending} className={BTN}>
            {t("sendCode")}
          </button>
        </form>
      ) : null}

      {view !== "password" && step === "code" ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            verify();
          }}
        >
          <p className="text-sm" role="status">
            {t("codeSent", { email })}
          </p>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t("code")}</span>
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className={`${INPUT} tracking-[0.4em]`}
            />
          </label>
          {needsPassword ? (
            <>
              {passwordField("new")}
              <label className="flex flex-col gap-1">
                <span className="text-sm font-medium">{t("confirmPassword")}</span>
                <input
                  type={showPw ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className={INPUT}
                />
              </label>
              <p className="text-sm text-muted">{t("passwordRule")}</p>
              {showToggle}
            </>
          ) : null}
          <button type="submit" disabled={pending} className={BTN}>
            {view === "signup" ? t("createAccount") : view === "reset" ? t("savePassword") : t("signIn")}
          </button>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <button type="button" disabled={pending || cooldown > 0} onClick={send} className={`${LINK} disabled:opacity-60`}>
              {cooldown > 0 ? t("resendIn", { s: cooldown }) : t("resend")}
            </button>
            <button type="button" onClick={() => go(view)} className={LINK}>
              {t("changeEmail")}
            </button>
          </div>
        </form>
      ) : null}

      <ErrorText error={error} />

      <nav aria-label={t("otherOptions")} className="flex flex-col items-start gap-2 border-t border-border-subtle pt-3">
        {view === "password" ? (
          <>
            <button type="button" onClick={() => go("reset")} className={LINK}>
              {t("forgot")}
            </button>
            <button type="button" onClick={() => go("code")} className={LINK}>
              {t("useCode")}
            </button>
            <p className="text-sm">
              {t("noAccount")}{" "}
              <button type="button" onClick={() => go("signup")} className={LINK}>
                {t("createAccount")}
              </button>
            </p>
          </>
        ) : (
          <>
            <button type="button" onClick={() => go("password")} className={LINK}>
              {view === "signup" ? t("haveAccount") : t("usePassword")}
            </button>
            {view !== "signup" ? (
              <p className="text-sm">
                {t("noAccount")}{" "}
                <button type="button" onClick={() => go("signup")} className={LINK}>
                  {t("createAccount")}
                </button>
              </p>
            ) : null}
          </>
        )}
      </nav>
    </div>
  );
}
