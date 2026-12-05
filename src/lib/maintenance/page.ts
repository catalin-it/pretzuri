// Maintenance mode response for public pages (migration 0037). Pure parts are unit-tested; the status fetch is
// cached in memory for a few seconds so the proxy does not hit the database on every request.
import en from "../../../messages/en.json";
import ro from "../../../messages/ro.json";

export type MaintenanceStatus = { active: boolean; message_ro: string; message_en: string; ends_at: string | null };
type Locale = "ro" | "en";
const TEXT: Record<Locale, typeof ro.Maintenance> = { ro: ro.Maintenance, en: en.Maintenance };

/** Paths that keep working during maintenance: the admin area (to turn it off), sign-in and the account. */
export function isMaintenanceExempt(pathname: string): boolean {
  return /^\/(ro|en)\/(admin|autentificare|cont|alerte)(\/|$)/.test(pathname);
}

export function localeOfPath(pathname: string): Locale {
  return pathname === "/en" || pathname.startsWith("/en/") ? "en" : "ro";
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Seconds for Retry-After: until the planned end (1 min .. 1 day), 1 hour when open-ended. */
export function retryAfterSeconds(endsAt: string | null, now = Date.now()): number {
  if (!endsAt) return 3600;
  const s = Math.ceil((new Date(endsAt).getTime() - now) / 1000);
  return Math.min(86_400, Math.max(60, Number.isFinite(s) ? s : 3600));
}

export function maintenanceHtml(status: MaintenanceStatus, locale: Locale): string {
  const t = TEXT[locale];
  const message = (locale === "en" && status.message_en.trim()) || status.message_ro.trim() || t.fallback;
  const when = status.ends_at
    ? t.until.replace(
        "{time}",
        new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "ro-RO", {
          day: "2-digit",
          month: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Bucharest",
        }).format(new Date(status.ends_at)),
      )
    : t.soon;
  const paragraphs = message
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return (
    `<!doctype html><html lang="${locale}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">` +
    `<title>${escapeHtml(t.title)}</title><style>` +
    "body{font-family:system-ui,sans-serif;max-width:36rem;margin:12vh auto;padding:0 1.25rem;color:#1a1a1a;line-height:1.55}" +
    "h1{color:#0b6e4f;font-size:1.6rem}.when{color:#555}" +
    `</style></head><body><h1>${escapeHtml(t.title)}</h1>${paragraphs}<p class="when">${escapeHtml(when)}</p></body></html>`
  );
}

const TTL_MS = 10_000;
let cached: { at: number; value: MaintenanceStatus } | null = null;

/** Current status (10 s in-memory cache). Fails open: if the database cannot be asked, the site stays up. */
export async function getMaintenanceStatus(restUrl: string, anonKey: string): Promise<MaintenanceStatus> {
  const now = Date.now();
  if (cached && now - cached.at < TTL_MS) return cached.value;
  const off: MaintenanceStatus = { active: false, message_ro: "", message_en: "", ends_at: null };
  try {
    const res = await fetch(`${restUrl}/rest/v1/rpc/maintenance_status`, {
      method: "POST",
      headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    const rows = res.ok ? ((await res.json()) as MaintenanceStatus[]) : [];
    const value = rows[0] ? { ...off, ...rows[0], active: rows[0].active === true } : off;
    cached = { at: now, value };
    return value;
  } catch {
    cached = { at: now, value: off };
    return off;
  }
}
