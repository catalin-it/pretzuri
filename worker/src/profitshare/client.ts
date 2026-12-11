// Profitshare affiliate API client (https://doc.profitshare.com/affiliates/docs/, apidoc 2024-07-01).
// Every request is signed: X-PS-Auth = hex(HMAC-SHA1(api_key, METHOD + route + "/?" + query + "/" + api_user + Date)),
// with the route without a leading slash and the query string as sent (brackets unencoded, like PHP's
// urldecode(http_build_query())). The server rejects a Date more than 20 s off.
// Secrets: the API user and key never appear in errors or logs; errors carry the route, status and API error code.
import crypto from "node:crypto";

export interface ProfitshareCredentials {
  user: string;
  key: string;
}

export interface ClientOptions {
  baseUrl?: string;
  /** Per request (connect + body). */
  timeoutMs?: number;
  /** Minimum gap between two requests of this client. The tightest documented limit is 60 calls / 60 s. */
  minIntervalMs?: number;
  /** Retries after 429 (waits a full minute) and after 5xx / network errors (short backoff). */
  maxRetries?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => Date;
  /** The string that is signed (default: the documented PHP form, see signatureString). */
  signString?: (method: string, route: string, query: string, user: string, date: string) => string;
}

/** setTimeout that ends early (rejecting) when the signal aborts, so a shutdown does not wait out a 429 pause. */
export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("aborted"));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface Advertiser {
  id: string;
  name: string;
  url: string | null;
  category: string | null;
  logo: string | null;
  /** Last product refresh at Profitshare ("2026-12-10 06:00:56"); null for advertisers without a product catalog. */
  lastUpdateProducts: string | null;
  /** Commission summary, e.g. "CPS 8.00%". */
  commission: string | null;
}

export interface ProductsPage {
  currentPage: number;
  /** NaN when the response has no usable total_pages. */
  totalPages: number;
  recordsPerPage: number;
  products: Record<string, unknown>[];
}

export interface AffiliateFeed {
  name: string;
  type: string;
  status: string;
  link: string;
  updatedAt: string | null;
  advertisers: { id: string; name: string }[];
}

export class ProfitshareApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly code: string | null,
  ) {
    super(message);
    this.name = "ProfitshareApiError";
  }
}

/** The Date header format the API expects (PHP gmdate('D, d M Y H:i:s T')): "Thu, 17 Jul 2012 14:52:54 GMT". */
export function psDate(d: Date): string {
  return d.toUTCString();
}

export function signatureString(method: string, route: string, query: string, user: string, date: string): string {
  // Verified against the live API on 2026-12-11 (tools/profitshare-probe.ts --sign-test): with a query the PHP
  // sample's form "route/?query/" is accepted; without one the server expects "route/" (the JavaScript sample), and
  // "route/?/" is rejected with InvalidSignature.
  const r = route.replace(/^\/+/, "");
  return `${method.toUpperCase()}${r}${query ? `/?${query}` : ""}/${user}${date}`;
}

export function signature(
  method: string,
  route: string,
  query: string,
  user: string,
  date: string,
  key: string,
  signString: (method: string, route: string, query: string, user: string, date: string) => string = signatureString,
): string {
  return crypto.createHmac("sha1", key).update(signString(method, route, query, user, date), "utf8").digest("hex");
}

/** "page=2&filters[advertiser]=45": keys and values as typed (digits, ids), no percent-encoding of brackets. */
export function queryString(params: Record<string, string | number | undefined>): string {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v)).replace(/%2C/gi, ",")}`)
    .join("&");
}

const API_ERROR_CODE = /^[A-Za-z_]{3,40}$/;

/** Extracts a short, safe error code ("InvalidSignature", "TOO_MANY_REQUESTS") from a JSON or XML error body. */
export function apiErrorCode(body: string): string | null {
  const xml = /<code>\s*([^<]{1,60})\s*<\/code>/i.exec(body)?.[1];
  if (xml && API_ERROR_CODE.test(xml.trim())) return xml.trim();
  try {
    const j = JSON.parse(body) as Record<string, unknown>;
    for (const c of [j.code, (j.error as Record<string, unknown> | undefined)?.code, j.error, j.errors]) {
      if (typeof c === "string" && API_ERROR_CODE.test(c)) return c;
    }
  } catch {
    /* not JSON */
  }
  return null;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);

export class ProfitshareClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly now: () => Date;
  private readonly signString: NonNullable<ClientOptions["signString"]>;
  /** Throttle shared by every client of the process (the limits are per account, not per client). */
  private static nextAt = 0;

  /** Tests only: forget the shared throttle state. */
  static resetThrottle(): void {
    ProfitshareClient.nextAt = 0;
  }
  /** Requests sent (tests, run notes). */
  requests = 0;

  constructor(
    private readonly creds: ProfitshareCredentials,
    opts: ClientOptions = {},
  ) {
    if (!creds.user || !creds.key) throw new Error("Profitshare API credentials are not set");
    this.baseUrl = (opts.baseUrl ?? "https://api.profitshare.ro").replace(/\/$/, "");
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.minIntervalMs = opts.minIntervalMs ?? 1_100;
    this.maxRetries = opts.maxRetries ?? 3;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? abortableSleep;
    this.now = opts.now ?? (() => new Date());
    this.signString = opts.signString ?? signatureString;
  }

  /** Signed request; returns the `result` member of the JSON body. */
  async request(method: "GET" | "POST", route: string, query = "", form?: string, signal?: AbortSignal): Promise<unknown> {
    const r = route.replace(/^\/+|\/+$/g, "");
    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw new Error("aborted");
      // Reserve the slot before waiting, so concurrent callers queue up instead of firing together.
      const at = Math.max(ProfitshareClient.nextAt, Date.now());
      ProfitshareClient.nextAt = at + this.minIntervalMs;
      if (at > Date.now()) await this.sleep(at - Date.now(), signal);
      const date = psDate(this.now());
      const headers: Record<string, string> = {
        Date: date,
        "X-PS-Client": this.creds.user,
        "X-PS-Accept": "json",
        "X-PS-Auth": signature(method, r, query, this.creds.user, date, this.creds.key, this.signString),
        Accept: "application/json",
        "User-Agent": "PretzuriFeedWorker/0.1",
      };
      if (form !== undefined) headers["Content-Type"] = "application/x-www-form-urlencoded";
      const timeout = AbortSignal.timeout(this.timeoutMs);
      let res: Response;
      let body: string;
      try {
        this.requests++;
        res = await this.fetchImpl(`${this.baseUrl}/${r}/?${query}`, {
          method,
          headers,
          body: form,
          redirect: "error",
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        body = await res.text();
      } catch (e) {
        if (signal?.aborted) throw new Error("aborted");
        if (attempt < this.maxRetries) {
          await this.sleep(2_000 * 2 ** attempt, signal);
          continue;
        }
        const why = e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network error";
        throw new ProfitshareApiError(`Profitshare ${method} ${r}: ${why}`, null, null);
      }
      if (res.status === 429 && attempt < this.maxRetries) {
        await this.sleep(61_000, signal);
        continue;
      }
      if (res.status >= 500 && attempt < this.maxRetries) {
        await this.sleep(2_000 * 2 ** attempt, signal);
        continue;
      }
      if (!res.ok) {
        const code = apiErrorCode(body);
        throw new ProfitshareApiError(`Profitshare ${method} ${r}: HTTP ${res.status}${code ? ` ${code}` : ""}`, res.status, code);
      }
      let json: unknown;
      try {
        json = JSON.parse(body);
      } catch {
        throw new ProfitshareApiError(`Profitshare ${method} ${r}: response is not JSON`, res.status, null);
      }
      if (json && typeof json === "object" && "result" in json) return (json as { result: unknown }).result;
      throw new ProfitshareApiError(`Profitshare ${method} ${r}: response has no result`, res.status, null);
    }
  }

  /** Advertisers of the affiliate account, with the affiliate's status at each. */
  async advertisers(signal?: AbortSignal): Promise<Advertiser[]> {
    const res = await this.request("GET", "affiliate-advertisers", "", undefined, signal);
    const list = Array.isArray(res) ? res : res && typeof res === "object" ? Object.values(res) : [];
    const out: Advertiser[] = [];
    for (const a of list as Record<string, unknown>[]) {
      const id = str(a?.id);
      if (!id) continue;
      // The live listing (2026-12-11) has no affiliate_statuses (documented, but absent): whether the account may use
      // an advertiser's products shows only when affiliate-products answers for it.
      const com = Array.isArray(a.commissions) ? (a.commissions as Record<string, unknown>[]) : [];
      out.push({
        id,
        name: str(a.name) ?? id,
        url: str(a.url),
        category: str(a.category),
        logo: str(a.logo),
        lastUpdateProducts: str(a.last_update_products),
        commission: com.map((c) => `${str(c.type) ?? ""} ${str(c.value) ?? ""}`.trim()).filter(Boolean).join(", ") || null,
      });
    }
    return out;
  }

  async productsPage(advertiserId: string, page: number, signal?: AbortSignal): Promise<ProductsPage> {
    if (!/^\d+$/.test(advertiserId)) throw new Error("invalid advertiser id");
    const q = queryString({ page, "filters[advertiser]": advertiserId });
    const res = (await this.request("GET", "affiliate-products", q, undefined, signal)) as Record<string, unknown> | null;
    const products = res && Array.isArray(res.products) ? (res.products as Record<string, unknown>[]) : [];
    const total = res?.total_pages;
    return {
      currentPage: Number(res?.current_page) || page,
      totalPages: total === undefined || total === null || total === "" ? NaN : Number(total),
      recordsPerPage: Number(res?.records_per_page) || 20,
      products: products.filter((p) => p && typeof p === "object"),
    };
  }

  async feeds(page = 1, signal?: AbortSignal): Promise<AffiliateFeed[]> {
    const res = (await this.request("GET", "affiliate-feeds", queryString({ page }), undefined, signal)) as
      | Record<string, unknown>
      | unknown[]
      | null;
    const list = Array.isArray(res) ? res : res && Array.isArray(res.feeds) ? res.feeds : [];
    return (list as Record<string, unknown>[]).map((f) => ({
      name: str(f.name) ?? "",
      type: str(f.type) ?? "",
      status: str(f.status) ?? "",
      link: str(f.link) ?? "",
      updatedAt: str(f.updated_at),
      advertisers: (Array.isArray(f.advertisers) ? f.advertisers : f.advertisers ? Object.values(f.advertisers) : [])
        .map((a) => a as Record<string, unknown>)
        .map((a) => ({ id: str(a.id) ?? "", name: str(a.name) ?? "" })),
    }));
  }

  /**
   * Tracking links for shop URLs (POST affiliate-links, 100 calls / 60 s). Returns ps_url by input url, matched by the
   * unique name sent with each URL (the echoed url may come back re-encoded), else by the echoed url.
   */
  async createLinks(urls: string[], signal?: AbortSignal): Promise<Map<string, string>> {
    const form = new URLSearchParams();
    const byName = new Map<string, string>();
    urls.forEach((url, i) => {
      const name = `pz${i}`;
      byName.set(name, url);
      form.append(`${i}[name]`, name);
      form.append(`${i}[url]`, url);
    });
    const res = await this.request("POST", "affiliate-links", "", form.toString(), signal);
    const list = Array.isArray(res) ? res : res && typeof res === "object" ? Object.values(res) : [];
    const inputs = new Set(urls);
    const out = new Map<string, string>();
    for (const l of list as Record<string, unknown>[]) {
      const ps = str(l?.ps_url)?.trim();
      if (!ps) continue;
      const name = str(l?.name)?.trim();
      const echoed = str(l?.url)?.trim();
      const url = (name && byName.get(name)) ?? (echoed && inputs.has(echoed) ? echoed : undefined);
      if (url) out.set(url, ps);
    }
    return out;
  }
}

export function credentialsFromEnv(env: NodeJS.ProcessEnv = process.env): ProfitshareCredentials | null {
  const user = env.PROFITSHARE_API_USER?.trim();
  const key = env.PROFITSHARE_API_KEY?.trim();
  return user && key ? { user, key } : null;
}
