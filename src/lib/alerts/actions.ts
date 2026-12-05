"use server";

import { redirect } from "@/i18n/navigation";
import { catalogClient } from "@/lib/catalog/queries";
import { parseUnsubscribeToken } from "./unsubscribe";

/** Confirmation button of /alerte/dezabonare: turns the alert off, then shows the result. No sign-in needed. */
export async function confirmUnsubscribe(formData: FormData): Promise<void> {
  const locale = formData.get("locale") === "en" ? "en" : "ro";
  const token = parseUnsubscribeToken(formData.get("t"));
  let status = "invalid";
  if (token) {
    const { data, error } = await catalogClient().rpc("alert_unsubscribe", { p_token: token });
    status = error ? "error" : data ? "done" : "invalid";
  }
  redirect({
    href: { pathname: "/alerte/dezabonare", query: token ? { t: token, stare: status } : { stare: status } },
    locale,
  });
}
