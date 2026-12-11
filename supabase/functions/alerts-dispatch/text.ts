// Pure helpers for alerts-dispatch (no Deno or npm imports): localized push/email texts and links.
// Unit-tested from tests/unit/alerts-dispatch-text.test.ts.

export type Locale = "ro" | "en";

export type AlertRow = {
  outbox_id: number;
  alert_id: number;
  locale: string | null;
  product_slug: string;
  product_title: string;
  merchant_name: string | null;
  price: number;
  target_price: number;
  /** One-click unsubscribe token (migration 0038); null on an older database. */
  unsubscribe_token?: string | null;
  /** Alert variant (migration 0051); missing on an older database = "target". */
  kind?: "target" | "drop" | "stock";
  /** drop: the price the user was shown before (when saved or last notified); stock: last known price. */
  ref_price?: number | null;
};

export type AlertKind = "target" | "drop" | "stock";
export const alertKind = (row: Pick<AlertRow, "kind">): AlertKind =>
  row.kind === "drop" || row.kind === "stock" ? row.kind : "target";

/**
 * The line under the price that says why the user is told (Omnibus-neutral: no "reduction", no percentages, only
 * what the user saw before). null when there is nothing to add.
 */
export function alertDetail(row: AlertRow, l: Locale): string | null {
  const k = alertKind(row);
  if (k === "target") return l === "en" ? `Your target: ${formatLei(row.target_price, l)}` : `Ținta ta: ${formatLei(row.target_price, l)}`;
  if (k === "drop") {
    if (row.ref_price == null) return null;
    const ref = formatLei(row.ref_price, l);
    return l === "en" ? `Before: ${ref} (when you set the alert or when we last told you)` : `Înainte: ${ref} (când ai setat alerta sau la ultima notificare)`;
  }
  return l === "en" ? "Back in stock. This alert has now switched itself off." : "Din nou în stoc. Alerta s-a oprit automat.";
}

export function resolveLocale(raw: string | null | undefined): Locale {
  return raw === "en" ? "en" : "ro";
}

/**
 * Price exactly as the web app shows it (src/lib/format formatPrice): ro "2.499,99 lei", en "RON 2,499.99".
 * Kept as a copy because the edge function cannot import from src/; a unit test keeps the two in step.
 */
export function formatLei(value: number, locale: Locale): string {
  const parts = new Intl.NumberFormat(locale === "en" ? "en-GB" : "ro-RO", {
    style: "currency",
    currency: "RON",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).formatToParts(value);
  return parts.map((p) => (p.type === "currency" && locale === "ro" ? "lei" : p.value)).join("");
}

export function productPath(row: Pick<AlertRow, "product_slug">, locale: Locale): string {
  return `/${locale}/p/${encodeURIComponent(row.product_slug)}`;
}

export function alertsPath(row: Pick<AlertRow, "alert_id">, locale: Locale): string {
  return `/${locale}/cont/alerte?alert=${row.alert_id}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** RFC 8058 one-click endpoint (POST) for the List-Unsubscribe header; null without a valid token. */
export function oneClickUnsubscribeUrl(row: Pick<AlertRow, "unsubscribe_token">, locale: Locale, siteUrl: string): string | null {
  const t = row.unsubscribe_token;
  if (!t || !UUID.test(t)) return null;
  return `${siteUrl.replace(/\/$/, "")}/api/alerts/unsubscribe?t=${t}&l=${locale}`;
}

/** Confirmation page that turns this alert off without signing in; null without a valid token. */
export function unsubscribePageUrl(row: Pick<AlertRow, "unsubscribe_token">, locale: Locale, siteUrl: string): string | null {
  const t = row.unsubscribe_token;
  if (!t || !UUID.test(t)) return null;
  return `${siteUrl.replace(/\/$/, "")}/${locale}/alerte/dezabonare?t=${t}`;
}

export function pushPayload(row: AlertRow): string {
  const l = resolveLocale(row.locale);
  const price = formatLei(row.price, l);
  const k = alertKind(row);
  const title =
    k === "stock" ? (l === "en" ? "Back in stock" : "Din nou în stoc") : k === "drop" ? (l === "en" ? "Lower price" : "Preț mai mic") : l === "en" ? "Price alert" : "Alertă de preț";
  const where = row.merchant_name ? (l === "en" ? ` at ${row.merchant_name}` : ` la ${row.merchant_name}`) : "";
  const ref = row.ref_price != null ? formatLei(row.ref_price, l) : null;
  const body =
    k === "stock"
      ? l === "en"
        ? `${row.product_title} is available again: ${price}${where}.`
        : `${row.product_title} este din nou disponibil: ${price}${where}.`
      : k === "drop"
        ? l === "en"
          ? `${row.product_title}: now ${price}${where}${ref ? ` (before: ${ref})` : ""}.`
          : `${row.product_title}: acum ${price}${where}${ref ? ` (înainte: ${ref})` : ""}.`
        : l === "en"
          ? `${row.product_title}: now ${price}${where} (your target: ${formatLei(row.target_price, l)}).`
          : `${row.product_title}: acum ${price}${where} (ținta ta: ${formatLei(row.target_price, l)}).`;
  return JSON.stringify({ title, body, url: productPath(row, l), tag: `alert-${row.alert_id}` });
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function emailMessage(
  row: AlertRow,
  siteUrl: string,
): { subject: string; text: string; html: string; unsubscribeUrl: string; oneClickUrl: string | null } {
  const l = resolveLocale(row.locale);
  const base = siteUrl.replace(/\/$/, "");
  const productUrl = `${base}${productPath(row, l)}`;
  const manageUrl = `${base}${alertsPath(row, l)}`;
  const stopUrl = unsubscribePageUrl(row, l, base);
  const oneClickUrl = oneClickUnsubscribeUrl(row, l, base);
  // Without a token (older database) the account page is the way to turn alerts off.
  const unsubscribeUrl = stopUrl ?? manageUrl;
  const price = formatLei(row.price, l);
  const shop = row.merchant_name ?? "";
  const k = alertKind(row);
  const detail = alertDetail(row, l) ?? "";
  const t =
    l === "en"
      ? {
          subject:
            k === "stock"
              ? `Back in stock: ${row.product_title}, from ${price}`
              : k === "drop"
                ? `Lower price: ${row.product_title} is now ${price}`
                : `Price alert: ${row.product_title} is now ${price}`,
          intro:
            k === "stock"
              ? `${row.product_title} is available again.`
              : k === "drop"
                ? `The lowest price of ${row.product_title} went down.`
                : `Good news: the price of ${row.product_title} reached your target.`,
          now: `Lowest total price (incl. shipping): ${price}${shop ? ` at ${shop}` : ""}`,
          target: detail,
          cta: "See the offers",
          note: "Prices change often; check the offer in the shop before you buy.",
          manage: "Manage your price alerts",
          stop: "Turn off this alert",
        }
      : {
          subject:
            k === "stock"
              ? `Din nou în stoc: ${row.product_title}, de la ${price}`
              : k === "drop"
                ? `Preț mai mic: ${row.product_title} costă acum ${price}`
                : `Alertă de preț: ${row.product_title} costă acum ${price}`,
          intro:
            k === "stock"
              ? `${row.product_title} este din nou disponibil.`
              : k === "drop"
                ? `Cel mai mic preț pentru ${row.product_title} a scăzut.`
                : `Vești bune: prețul pentru ${row.product_title} a ajuns la ținta ta.`,
          now: `Cel mai mic preț total (cu livrare): ${price}${shop ? ` la ${shop}` : ""}`,
          target: detail,
          cta: "Vezi ofertele",
          note: "Prețurile se schimbă des; verifică oferta în magazin înainte să cumperi.",
          manage: "Gestionează alertele de preț",
          stop: "Oprește această alertă",
        };
  const text = [t.intro, "", t.now, ...(t.target ? [t.target] : []), "", `${t.cta}: ${productUrl}`, "", t.note, "", ...(stopUrl ? [`${t.stop}: ${stopUrl}`] : []), `${t.manage}: ${manageUrl}`].join("\n");
  const e = escapeHtml;
  const html = `<!doctype html>
<html lang="${l}"><body style="margin:0;padding:24px;background:#f4f6f8;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#17202a">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:28px">
<h1 style="margin:0 0 16px;font-size:24px;color:#0b6e4f">Pretzuri</h1>
<p>${e(t.intro)}</p>
<p style="font-size:18px;font-weight:700">${e(t.now)}</p>
${t.target ? `<p>${e(t.target)}</p>` : ""}
<p><a href="${e(productUrl)}" style="display:inline-block;background:#0b6e4f;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none">${e(t.cta)}</a></p>
<p style="font-size:13px;color:#5d6d7e">${e(t.note)}</p>
<p style="font-size:12px;color:#5d6d7e">${stopUrl ? `<a href="${e(stopUrl)}">${e(t.stop)}</a> · ` : ""}<a href="${e(manageUrl)}">${e(t.manage)}</a></p>
</div></body></html>`;
  return { subject: t.subject, text, html, unsubscribeUrl, oneClickUrl };
}

/** Rows for one digest email: newest row per alert, oldest alert first (stable order in the message). */
export function digestItems<T extends Pick<AlertRow, "alert_id"> & { outbox_id: number }>(rows: T[]): T[] {
  const newest = new Map<number, T>();
  for (const r of rows) {
    const cur = newest.get(r.alert_id);
    if (!cur || r.outbox_id > cur.outbox_id) newest.set(r.alert_id, r);
  }
  return [...newest.values()].sort((a, b) => a.alert_id - b.alert_id);
}

/**
 * Daily digest (profiles.alert_email_digest): one email listing every alert that reached its target since the last
 * digest. Each item links to the product and to its own one-click "turn off" page; the List-Unsubscribe header is
 * the account's alerts page (a single header cannot turn off several alerts).
 */
export function digestMessage(
  rows: AlertRow[],
  siteUrl: string,
  daily = true,
): { subject: string; text: string; html: string; unsubscribeUrl: string } {
  const first = rows[0];
  const l = resolveLocale(first?.locale);
  const base = siteUrl.replace(/\/$/, "");
  const manageUrl = `${base}/${l}/cont/alerte`;
  const n = rows.length;
  // Romanian: "de" before the noun for 20-99, 100, 120, ... (not 1-19, 101-119).
  const de = n % 100 === 0 || n % 100 >= 20 ? "de " : "";
  const allTarget = rows.every((r) => alertKind(r) === "target");
  const t =
    l === "en"
      ? {
          subject: `Price alerts: ${n} ${n === 1 ? "product reached its" : "products reached their"} target`,
          intro: daily
            ? `Your daily price alert summary: ${n === 1 ? "this product reached its" : "these products reached their"} target.`
            : `Good news: ${n === 1 ? "this product reached its" : "these products reached their"} target.`,
          now: (price: string, shop: string) => `Lowest total price (incl. shipping): ${price}${shop ? ` at ${shop}` : ""}`,
          cta: "See the offers",
          stop: "Turn off this alert",
          note: daily
            ? "Prices change often; check the offer in the shop before you buy. You get this summary once a day; change it in your account."
            : "Prices change often; check the offer in the shop before you buy.",
          manage: "Manage your price alerts",
        }
      : {
          subject: `Alerte de preț: ${n === 1 ? "un produs a ajuns" : `${n} ${de}produse au ajuns`} la țintă`,
          intro: daily
            ? `Rezumatul zilnic al alertelor tale: ${n === 1 ? "acest produs a ajuns" : "aceste produse au ajuns"} la ținta ta.`
            : `Vești bune: ${n === 1 ? "acest produs a ajuns" : "aceste produse au ajuns"} la ținta ta.`,
          now: (price: string, shop: string) => `Cel mai mic preț total (cu livrare): ${price}${shop ? ` la ${shop}` : ""}`,
          cta: "Vezi ofertele",
          stop: "Oprește această alertă",
          note: daily
            ? "Prețurile se schimbă des; verifică oferta în magazin înainte să cumperi. Primești acest rezumat o dată pe zi; îl poți schimba din contul tău."
            : "Prețurile se schimbă des; verifică oferta în magazin înainte să cumperi.",
          manage: "Gestionează alertele de preț",
        };
  const items = rows.map((r) => {
    const stopUrl = unsubscribePageUrl(r, l, base);
    return {
      title: r.product_title,
      url: `${base}${productPath(r, l)}`,
      now: t.now(formatLei(r.price, l), r.merchant_name ?? ""),
      target: alertDetail(r, l) ?? "",
      stopUrl,
    };
  });
  const text = [
    t.intro,
    "",
    ...items.flatMap((i) => [i.title, i.now, ...(i.target ? [i.target] : []), `${t.cta}: ${i.url}`, ...(i.stopUrl ? [`${t.stop}: ${i.stopUrl}`] : []), ""]),
    t.note,
    "",
    `${t.manage}: ${manageUrl}`,
  ].join("\n");
  const e = escapeHtml;
  const html = `<!doctype html>
<html lang="${l}"><body style="margin:0;padding:24px;background:#f4f6f8;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#17202a">
<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:28px">
<h1 style="margin:0 0 16px;font-size:24px;color:#0b6e4f">Pretzuri</h1>
<p>${e(t.intro)}</p>
${items
  .map(
    (i) => `<div style="border-top:1px solid #e5e8eb;padding:12px 0">
<p style="margin:0 0 4px;font-weight:700"><a href="${e(i.url)}" style="color:#17202a">${e(i.title)}</a></p>
<p style="margin:0">${e(i.now)}</p>
${i.target ? `<p style="margin:0 0 6px;color:#5d6d7e">${e(i.target)}</p>` : ""}
<p style="margin:0;font-size:13px"><a href="${e(i.url)}">${e(t.cta)}</a>${i.stopUrl ? ` · <a href="${e(i.stopUrl)}">${e(t.stop)}</a>` : ""}</p>
</div>`,
  )
  .join("\n")}
<p style="font-size:13px;color:#5d6d7e">${e(t.note)}</p>
<p style="font-size:12px;color:#5d6d7e"><a href="${e(manageUrl)}">${e(t.manage)}</a></p>
</div></body></html>`;
  if (!allTarget) {
    // Mixed kinds (any drop, back in stock): a neutral subject and intro instead of "reached the target".
    const neutral =
      l === "en"
        ? {
            subject: `Price alerts: ${n} ${n === 1 ? "update" : "updates"}`,
            intro: daily ? "Your daily price alert summary:" : "News from your price alerts:",
          }
        : {
            subject: `Alerte de preț: ${n === 1 ? "o noutate" : `${n} ${de}noutăți`}`,
            intro: daily ? "Rezumatul zilnic al alertelor tale:" : "Noutăți de la alertele tale de preț:",
          };
    return {
      subject: neutral.subject,
      text: text.replace(t.intro, neutral.intro),
      html: html.replace(`<p>${e(t.intro)}</p>`, `<p>${e(neutral.intro)}</p>`),
      unsubscribeUrl: manageUrl,
    };
  }
  return { subject: t.subject, text, html, unsubscribeUrl: manageUrl };
}

const PUSH_HOST_SUFFIXES = ["fcm.googleapis.com", "push.services.mozilla.com", "notify.windows.com", "push.apple.com"];

/** SSRF guard: only POST to known browser push services. */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  return PUSH_HOST_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`));
}

export function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const n = Math.max(ab.length, bb.length);
  for (let i = 0; i < n; i++) diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

export type ContactPending = { id: number; category: string; created_at: string };

const CONTACT_CATEGORY_RO: Record<string, string> = {
  operator_data: "date de identificare operator",
  gdpr: "GDPR",
  dsa_notice: "notificare DSA",
  authority: "autoritate",
  consumer: "reclamație consumator",
  security: "securitate",
  partnership: "parteneriat magazin",
  other: "altele",
};

/**
 * Operator notification for new contact requests (Romanian, the operator's language). No requester data (name,
 * email, text) leaves the database: only ids, categories, times and the admin link.
 */
export function contactNotifyMessage(rows: ContactPending[], siteUrl: string): { subject: string; text: string } {
  const base = siteUrl.replace(/\/$/, "");
  const link = `${base}/ro/admin/contact`;
  const time = (iso: string) =>
    new Intl.DateTimeFormat("ro-RO", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Bucharest",
    }).format(new Date(iso));
  const n = rows.length;
  const subject = n === 1 ? "Pretzuri: o cerere de contact nouă" : `Pretzuri: ${n} cereri de contact noi`;
  const lines = rows.map((r) => `- #${r.id} · ${CONTACT_CATEGORY_RO[r.category] ?? r.category} · ${time(r.created_at)}`);
  const text = [
    n === 1 ? "A sosit o cerere nouă prin formularul de contact:" : `Au sosit ${n} cereri noi prin formularul de contact:`,
    "",
    ...lines,
    "",
    `Le găsești în panoul de administrare: ${link}`,
    "",
    "Termene: GDPR 1 lună; notificări DSA fără întârziere nejustificată.",
  ].join("\n");
  return { subject, text };
}

// ---- Feed health alerts (migration 0048): operator email when a feed turns red or recovers.

export type FeedHealthPending = {
  id: number;
  feed_source_id: number;
  feed_name: string;
  merchant_name: string;
  state: "bad" | "ok";
  detail: string;
  created_at: string;
};

const FEED_FLAG_RO: Record<string, string> = {
  failed: "ultimul import a eșuat",
  late: "importul întârzie (worker oprit sau blocat?)",
  recovered: "și-a revenit",
  inactive: "dezactivat",
};

/** Operator notification (Romanian, the operator's language): red feeds first, then recoveries, with admin links. */
export function feedHealthMessage(rows: FeedHealthPending[], siteUrl: string): { subject: string; text: string } {
  const base = siteUrl.replace(/\/$/, "");
  // Names come from admin input: no control characters in the subject or the lines.
  const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  const name = (r: FeedHealthPending) => `${clean(r.merchant_name)} · ${clean(r.feed_name)}`;
  const why = (d: string) =>
    d
      .split(",")
      .filter(Boolean)
      .map((f) => FEED_FLAG_RO[f] ?? clean(f))
      .join("; ");
  const line = (r: FeedHealthPending) => `- ${name(r)}: ${why(r.detail)}\n  ${base}/ro/admin/feeds/${r.feed_source_id}`;
  const bad = rows.filter((r) => r.state === "bad");
  const ok = rows.filter((r) => r.state === "ok");
  const subject = bad.length
    ? bad.length === 1
      ? `Pretzuri: feedul ${name(bad[0])} are probleme`
      : `Pretzuri: ${bad.length} feeduri au probleme`
    : ok.length === 1
      ? `Pretzuri: feedul ${name(ok[0])} și-a revenit`
      : `Pretzuri: ${ok.length} feeduri și-au revenit`;
  const text = [
    ...(bad.length ? ["Feeduri cu probleme:", ...bad.map(line), ""] : []),
    ...(ok.length ? ["Feeduri care și-au revenit:", ...ok.map(line), ""] : []),
    `Starea tuturor feedurilor: ${base}/ro/admin`,
  ].join("\n");
  return { subject, text };
}

// ---- Scheduled job health (migration 0071): operator email when a pg_cron job fails or stops running.

export type JobHealthPending = {
  id: number;
  jobname: string;
  state: "bad" | "ok";
  detail: string;
  message: string | null;
  created_at: string;
};

const JOB_FLAG_RO: Record<string, string> = {
  failed: "ultima rulare a eșuat",
  late: "nu a mai rulat la timp (pg_cron oprit sau blocat?)",
  recovered: "și-a revenit",
  removed: "a fost oprită sau ștearsă",
};

/** Operator notification (Romanian): red jobs first with the error text, then recoveries; link to the dashboard. */
export function jobHealthMessage(all: JobHealthPending[], siteUrl: string): { subject: string; text: string } {
  const base = siteUrl.replace(/\/$/, "");
  // Several changes of one job in one batch (red, then recovered): only its newest state is news.
  const newest = new Map<string, JobHealthPending>();
  for (const r of all) if ((newest.get(r.jobname)?.id ?? -Infinity) < r.id) newest.set(r.jobname, r);
  const rows = [...newest.values()].sort((a, b) => a.id - b.id);
  const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  const name = (r: JobHealthPending) => clean(r.jobname.replace(/^pretzuri_/, ""));
  // The raw pg_cron error text is not mailed: it can carry SQL details or row values (e.g. "Key (x)=(...)") and the
  // mailbox is outside our control. The admin dashboard shows it to staff.
  const line = (r: JobHealthPending) =>
    `- ${name(r)}: ${JOB_FLAG_RO[r.detail] ?? clean(r.detail)}${r.message ? " (textul erorii: în panoul de administrare)" : ""}`;
  const bad = rows.filter((r) => r.state === "bad");
  const ok = rows.filter((r) => r.state === "ok");
  const subject = bad.length
    ? bad.length === 1
      ? `Pretzuri: sarcina programată ${name(bad[0])} are probleme`
      : `Pretzuri: ${bad.length} sarcini programate au probleme`
    : ok.length === 1
      ? `Pretzuri: sarcina programată ${name(ok[0])} și-a revenit`
      : `Pretzuri: ${ok.length} sarcini programate și-au revenit`;
  const text = [
    ...(bad.length ? ["Sarcini programate cu probleme:", ...bad.map(line), ""] : []),
    ...(ok.length ? ["Sarcini care și-au revenit:", ...ok.map(line), ""] : []),
    `Starea tuturor sarcinilor: ${base}/ro/admin`,
  ].join("\n");
  return { subject, text };
}

// ---- DSA notifications (migration 0040): receipt / decision to the reporter, statement of reasons to the author.

export type NoticeRow = {
  id: number;
  kind: "dsa_receipt" | "dsa_decision" | "review_decision";
  locale: string | null;
  merchant_name: string;
  reason: string | null;
  outcome: string | null;
  decision: string | null;
  report_id: number | null;
  created_at: string;
  /** review_decision: the decision followed a report (art. 17(3)(b)); 0041. */
  via_notice?: boolean;
  /** dsa_decision: the reported review was removed; 0041. */
  review_removed?: boolean;
};

const REPORT_REASON: Record<Locale, Record<string, string>> = {
  ro: {
    illegal: "conținut ilegal",
    fake: "recenzie falsă sau înșelătoare",
    offensive: "conținut jignitor",
    personal_data: "date personale",
    spam: "spam sau publicitate",
    other: "alt motiv",
  },
  en: {
    illegal: "illegal content",
    fake: "fake or misleading review",
    offensive: "offensive content",
    personal_data: "personal data",
    spam: "spam or advertising",
    other: "other reason",
  },
};

function noticeTime(iso: string, l: Locale): string {
  return new Intl.DateTimeFormat(l === "en" ? "en-GB" : "ro-RO", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Bucharest",
  }).format(new Date(iso));
}

/** Plain-text email for one DSA notification. Wording mirrors the terms (re-review, art. 21 bodies, courts). */
export function noticeMessage(row: NoticeRow, siteUrl: string): { subject: string; text: string } {
  const l = resolveLocale(row.locale);
  const base = siteUrl.replace(/\/$/, "");
  const contact = `${base}/${l}/contact`;
  const terms = `${base}/${l}/termeni`;
  // Shop names come from feeds: no control characters (CR/LF) in a subject line.
  const shop = row.merchant_name.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  const reason = row.reason ? (REPORT_REASON[l][row.reason] ?? row.reason) : "";
  const ref = row.report_id ? `#${row.report_id}` : `#N${row.id}`;
  const when = noticeTime(row.created_at, l);
  const decision = (row.decision ?? "").trim();
  const redress =
    l === "en"
      ? [
          "If you disagree, you can ask us to look at it again through the contact form (" + contact + ", quoting " + ref + ").",
          "You can also turn to a certified out-of-court dispute settlement body (DSA art. 21) or to the courts.",
          "Terms: " + terms,
        ]
      : [
          "Dacă nu ești de acord, ne poți cere o nouă analiză prin formularul de contact (" + contact + ", cu referința " + ref + ").",
          "Te poți adresa și unui organism certificat de soluționare extrajudiciară a litigiilor (art. 21 DSA) sau instanței.",
          "Termeni: " + terms,
        ];
  const sign = l === "en" ? "The Pretzuri team" : "Echipa Pretzuri";
  let subject: string;
  let body: string[];
  if (row.kind === "dsa_receipt") {
    subject = l === "en" ? `We received your report ${ref}` : `Am primit raportarea ta ${ref}`;
    body =
      l === "en"
        ? [
            `We received your report (${ref}, ${when}) about a review of the shop ${shop}.`,
            `Reason given: ${reason}.`,
            "We will look at it carefully, without automated decisions, and email you our decision.",
          ]
        : [
            `Am primit raportarea ta (${ref}, ${when}) despre o recenzie a magazinului ${shop}.`,
            `Motivul indicat: ${reason}.`,
            "O analizăm cu atenție, fără decizii automate, și îți trimitem decizia pe email.",
          ];
  } else if (row.kind === "dsa_decision") {
    const actioned = row.outcome === "actioned";
    subject = l === "en" ? `Decision on your report ${ref}` : `Decizia privind raportarea ta ${ref}`;
    body =
      l === "en"
        ? [
            `About your report ${ref} on a review of the shop ${shop} (reason: ${reason}):`,
            actioned
              ? row.review_removed
                ? "Decision: we found the report justified and removed the review; it is no longer shown."
                : "Decision: we found the report justified; the review itself was not removed."
              : "Decision: we kept the review; we did not find a breach of the law or of our terms.",
            decision ? `Reasons: ${decision}` : "",
            "The decision was made by a person, without automated means.",
            "",
            ...redress,
          ]
        : [
            `Despre raportarea ta ${ref} privind o recenzie a magazinului ${shop} (motiv: ${reason}):`,
            actioned
              ? row.review_removed
                ? "Decizia: am considerat raportarea întemeiată și am eliminat recenzia; nu mai este afișată."
                : "Decizia: am considerat raportarea întemeiată; recenzia nu a fost eliminată."
              : "Decizia: am păstrat recenzia; nu am găsit o încălcare a legii sau a termenilor noștri.",
            decision ? `Motivare: ${decision}` : "",
            "Decizia a fost luată de o persoană, fără mijloace automate.",
            "",
            ...redress,
          ];
  } else {
    const removed = row.outcome === "removed";
    subject =
      l === "en"
        ? `Your review of ${shop} was ${removed ? "removed" : "not published"}`
        : `Recenzia ta pentru ${shop} a fost ${removed ? "eliminată" : "respinsă"}`;
    body =
      l === "en"
        ? [
            removed
              ? `We removed your review of the shop ${shop}; it is no longer shown on Pretzuri.`
              : `We did not publish your review of the shop ${shop}.`,
            row.via_notice
              ? `The decision followed a report by another user (reason given: ${reason}).`
              : "The decision followed our own check, not a report.",
            decision ? `Reasons: ${decision}` : "",
            removed
              ? "Scope: permanent, for all visitors of the site."
              : "Scope: the review is not shown to anyone; you can write a new one that follows the rules.",
            (row.reason === "illegal" ? "Ground: illegal content (as reported) and our terms for reviews (" : "Ground: our terms for reviews (") +
              terms +
              "). The decision was made by a person, without automated means.",
            "",
            ...redress,
          ]
        : [
            removed
              ? `Am eliminat recenzia ta pentru magazinul ${shop}; nu mai este afișată pe Pretzuri.`
              : `Nu am publicat recenzia ta pentru magazinul ${shop}.`,
            row.via_notice
              ? `Decizia a urmat unei raportări făcute de un alt utilizator (motiv indicat: ${reason}).`
              : "Decizia a urmat verificării noastre, nu unei raportări.",
            decision ? `Motivare: ${decision}` : "",
            removed
              ? "Durată și întindere: permanent, pentru toți vizitatorii site-ului."
              : "Durată și întindere: recenzia nu este afișată nimănui; poți scrie una nouă care respectă regulile.",
            (row.reason === "illegal" ? "Temei: conținut ilegal (conform raportării) și regulile pentru recenzii din termeni (" : "Temei: regulile pentru recenzii din termeni (") +
              terms +
              "). Decizia a fost luată de o persoană, fără mijloace automate.",
            "",
            ...redress,
          ];
  }
  const text = [...body.filter((s, i, a) => s !== "" || (i > 0 && a[i - 1] !== "")), "", sign].join("\n");
  return { subject, text };
}
