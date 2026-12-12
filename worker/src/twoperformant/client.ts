import { abortableSleep } from "../profitshare/client.js";
// 2Performant affiliate API client (https://doc.2performant.com/, apidoc 2025-02-05; the MIT PHP client
// github.com/2Parale/2Performant-php was read for the product feed routes, nothing copied).
// Auth: POST /users/sign_in.json with {"user":{email,password}} and the account's `user-key` header; the session comes
// back as access-token / client / uid headers and every response may rotate access-token (devise_token_auth).
// Secrets (email, password, user key, tokens) never appear in errors or logs.

export interface TwoPerformantCredentials {
  email: string;
  password: string;
  userKey: string | null;
}

export interface TpClientOptions {
  baseUrl?: string;
  timeoutMs?: number;
  /** Gap between requests (sign-in shares a 100/min limit; the others are undocumented). */
  minIntervalMs?: number;
  maxRetries?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Worker shutdown: ends requests and pauses early. */
  signal?: AbortSignal;
  /** Shared between runs: one sign-in serves every feed, and a refused sign-in is not repeated for a while. */
  sessionStore?: TpSessionStore;
  now?: () => number;
}

export interface TpSession {
  accessToken: string;
  client: string;
  uid: string;
}

export interface TpSessionStore {
  session: TpSession | null;
  affCode: string | null;
  /** After a refused sign-in (HTTP 401) no new attempt before this time: repeated failed logins lock the account. */
  signInBlockedUntil: number;
}

export function newTpSessionStore(): TpSessionStore {
  return { session: null, affCode: null, signInBlockedUntil: 0 };
}

/** Pause after a refused sign-in. */
export const SIGN_IN_COOLDOWN_MS = 60 * 60_000;

export class TwoPerformantApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "TwoPerformantApiError";
  }
}

export interface TpProgram {
  id: number;
  slug: string | null;
  name: string;
  mainUrl: string | null;
  /** The program's code: the `unique` parameter of quicklinks. */
  uniqueCode: string | null;
  status: string | null;
  /** accepted | pending | rejected | null (not applied). */
  relation: string | null;
  productFeedsCount: number;
  productsCount: number;
  /** Advertiser's preference for price comparison traffic: yes | maybe | no | null (not stated). */
  comparator: string | null;
  category: string | null;
  commission: string | null;
}

export interface TpFeed {
  id: number;
  name: string;
  productsCount: number;
  updatedAt: string | null;
  programId: number | null;
}

export interface TpPage<T> {
  items: T[];
  page: number;
  pages: number;
}

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN);
const str = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : typeof v === "number" ? String(v) : null);

/** Page count from the answer; NaN when missing, so a feed reader can fail instead of stopping early. */
function pagination(body: Record<string, unknown>): number {
  for (const k of ["metadata", "facets"]) {
    const p = (body[k] as Record<string, unknown> | undefined)?.pagination as Record<string, unknown> | undefined;
    const n = num(p?.pages);
    if (Number.isFinite(n)) return n;
  }
  return NaN;
}
const pagesOr = (n: number, page: number) => (Number.isFinite(n) ? n : page);

/** Comparator preference from advertiser_traffic_sources [{name, usage}]. */
export function comparatorUsage(sources: unknown): string | null {
  if (!Array.isArray(sources)) return null;
  for (const s of sources as Record<string, unknown>[]) {
    const name = String(s?.name ?? "").toLowerCase();
    if (/compar/.test(name)) return str(s.usage);
  }
  return null;
}

export class TwoPerformantClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly signal: AbortSignal | undefined;
  private readonly store: TpSessionStore;
  private readonly now: () => number;
  private nextAt = 0;
  requests = 0;

  constructor(
    private readonly creds: TwoPerformantCredentials,
    opts: TpClientOptions = {},
  ) {
    if (!creds.email || !creds.password) throw new Error("2Performant credentials are not set");
    this.baseUrl = (opts.baseUrl ?? "https://api.2performant.com").replace(/\/$/, "");
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.minIntervalMs = opts.minIntervalMs ?? 1_000;
    this.maxRetries = opts.maxRetries ?? 3;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.sleep = opts.sleep ?? abortableSleep;
    this.signal = opts.signal;
    this.store = opts.sessionStore ?? newTpSessionStore();
    this.now = opts.now ?? Date.now;
  }

  /** Affiliate's own code (the `aff_code` of quicklinks), from the sign-in answer. */
  get affCode(): string | null {
    return this.store.affCode;
  }

  private async send(method: "GET" | "POST", path: string, query: URLSearchParams | null, body: unknown, auth: boolean) {
    const route = path.replace(/^\/+/, "").replace(/\.json$/, "");
    for (let attempt = 0; ; attempt++) {
      const at = Math.max(this.nextAt, Date.now());
      this.nextAt = at + this.minIntervalMs;
      if (this.signal?.aborted) throw new Error("aborted (worker shutting down)");
      if (at > Date.now()) await this.sleep(at - Date.now(), this.signal);
      const headers: Record<string, string> = { Accept: "application/json", "User-Agent": "PretzuriFeedWorker/0.1" };
      if (body !== undefined) headers["Content-Type"] = "application/json";
      if (!auth && this.creds.userKey) headers["user-key"] = this.creds.userKey;
      if (auth) {
        if (!this.store.session) await this.signIn();
        const session = this.store.session!;
        Object.assign(headers, { "access-token": session.accessToken, client: session.client, uid: session.uid });
      }
      let res: Response;
      let text: string;
      try {
        this.requests++;
        res = await this.fetchImpl(`${this.baseUrl}/${route}.json${query && [...query].length ? `?${query}` : ""}`, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          redirect: "error",
          signal: this.signal ? AbortSignal.any([this.signal, AbortSignal.timeout(this.timeoutMs)]) : AbortSignal.timeout(this.timeoutMs),
        });
        text = await res.text();
      } catch (e) {
        if (this.signal?.aborted) throw new Error("aborted (worker shutting down)");
        if (attempt < this.maxRetries) {
          await this.sleep(2_000 * 2 ** attempt, this.signal);
          continue;
        }
        const why = e instanceof Error && e.name === "TimeoutError" ? "timeout" : "network error";
        throw new TwoPerformantApiError(`2Performant ${method} ${route}: ${why}`, null);
      }
      // devise_token_auth rotates the access token: keep the newest one.
      const tok = res.headers.get("access-token");
      if (auth && tok && this.store.session) this.store.session.accessToken = tok;
      if (res.status === 429 && attempt < this.maxRetries) {
        await this.sleep(5 * 60_000 + 5_000, this.signal);
        continue;
      }
      if (res.status === 401 && auth && attempt < this.maxRetries) {
        this.store.session = null; // expired session: sign in again
        continue;
      }
      if (res.status >= 500 && attempt < this.maxRetries) {
        await this.sleep(2_000 * 2 ** attempt, this.signal);
        continue;
      }
      if (!res.ok) throw new TwoPerformantApiError(`2Performant ${method} ${route}: HTTP ${res.status}`, res.status);
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        throw new TwoPerformantApiError(`2Performant ${method} ${route}: response is not JSON`, res.status);
      }
      return { json: json as Record<string, unknown>, headers: res.headers };
    }
  }

  /** Signs in unless a session is already stored (shared store: one sign-in for many runs). */
  async signIn(): Promise<void> {
    if (this.store.session && this.store.affCode) return;
    if (this.now() < this.store.signInBlockedUntil) {
      throw new TwoPerformantApiError(
        `2Performant sign-in refused earlier (HTTP 401); not retried before ${new Date(this.store.signInBlockedUntil).toISOString()}`,
        401,
      );
    }
    let answer: Awaited<ReturnType<TwoPerformantClient["send"]>>;
    try {
      answer = await this.send("POST", "users/sign_in", null, { user: { email: this.creds.email, password: this.creds.password } }, false);
    } catch (e) {
      if (e instanceof TwoPerformantApiError && e.status === 401) this.store.signInBlockedUntil = this.now() + SIGN_IN_COOLDOWN_MS;
      throw e;
    }
    const { json, headers } = answer;
    const accessToken = headers.get("access-token");
    const client = headers.get("client");
    const uid = headers.get("uid");
    if (!accessToken || !client || !uid) throw new TwoPerformantApiError("2Performant sign-in: no session headers in the answer", null);
    const user = (json.user ?? {}) as Record<string, unknown>;
    if (user.role && user.role !== "affiliate") throw new TwoPerformantApiError(`2Performant sign-in: account role is ${String(user.role)}, not affiliate`, null);
    this.store.session = { accessToken, client, uid };
    this.store.affCode = str(user.unique_code);
  }

  async programs(page = 1, relation?: string, perpage = 50): Promise<TpPage<TpProgram>> {
    const q = new URLSearchParams({ page: String(page), perpage: String(perpage) });
    if (relation) q.set("filter[relation]", relation);
    const { json } = await this.send("GET", "affiliate/programs", q, undefined, true);
    const list = Array.isArray(json.programs) ? (json.programs as Record<string, unknown>[]) : [];
    return {
      page,
      pages: pagesOr(pagination(json), page),
      items: list.map((p) => {
        const cat = p.category as Record<string, unknown> | undefined;
        const af = p.affrequest as Record<string, unknown> | undefined;
        return {
          id: num(p.id),
          slug: str(p.slug),
          name: str(p.name) ?? String(p.id),
          mainUrl: str(p.main_url),
          uniqueCode: str(p.unique_code),
          status: str(p.status),
          relation: str(af?.status),
          productFeedsCount: num(p.product_feeds_count) || 0,
          productsCount: num(p.products_count) || 0,
          comparator: comparatorUsage(p.advertiser_traffic_sources),
          category: str(cat?.name) ?? str(p.category),
          commission: str(p.default_sale_commission_rate),
        };
      }),
    };
  }

  /** The program's code (`unique` of quicklinks); null when the program is unknown to this account. */
  async programCode(programId: number): Promise<string | null> {
    const { json } = await this.send("GET", `affiliate/programs/${programId}`, null, undefined, true);
    return str((json.program as Record<string, unknown> | undefined)?.unique_code);
  }

  async productFeeds(page = 1, programId?: number, perpage = 50): Promise<TpPage<TpFeed>> {
    const q = new URLSearchParams({ page: String(page), perpage: String(perpage) });
    if (programId) q.set("filter[program_id]", String(programId));
    const { json } = await this.send("GET", "affiliate/product_feeds", q, undefined, true);
    const list = Array.isArray(json.product_feeds) ? (json.product_feeds as Record<string, unknown>[]) : [];
    return {
      page,
      pages: pagesOr(pagination(json), page),
      items: list.map((f) => ({
        id: num(f.id),
        name: str(f.name) ?? String(f.id),
        productsCount: num(f.products_count) || 0,
        updatedAt: str(f.updated_at),
        programId: Number.isFinite(num((f.program as Record<string, unknown> | undefined)?.id)) ? num((f.program as Record<string, unknown>).id) : null,
      })),
    };
  }

  /** The program a feed belongs to (null when the feed is not visible to this account). */
  async feedProgram(feedId: number, programId: number): Promise<number | null> {
    for (let page = 1, pages = 1; page <= pages && page <= 50; page++) {
      const res = await this.productFeeds(page, programId);
      pages = res.pages;
      const f = res.items.find((x) => x.id === feedId);
      if (f) return f.programId;
    }
    return null;
  }

  async feedProducts(feedId: number, page = 1, perpage = 100): Promise<TpPage<Record<string, unknown>>> {
    const q = new URLSearchParams({ page: String(page), perpage: String(perpage) });
    const { json } = await this.send("GET", `affiliate/product_feeds/${feedId}/products`, q, undefined, true);
    const list = Array.isArray(json.products) ? (json.products as Record<string, unknown>[]) : [];
    return { page, pages: pagination(json), items: list };
  }
}

/** Quicklink (deep link) to a shop URL: allowed by the network terms ("quick links generated by Affiliates"). */
export function quicklink(affCode: string, programCode: string, url: string): string {
  const u = new URL("https://event.2performant.com/events/click");
  u.searchParams.set("ad_type", "quicklink");
  u.searchParams.set("aff_code", affCode);
  u.searchParams.set("unique", programCode);
  u.searchParams.set("redirect_to", url);
  return u.toString();
}

const b64 = (v: string | undefined) => (v ? Buffer.from(v.trim(), "base64").toString("utf8") : "");

export function tpCredentialsFromEnv(env: NodeJS.ProcessEnv = process.env): TwoPerformantCredentials | null {
  const email = b64(env.TWOPERFORMANT_EMAIL_B64).trim();
  const password = b64(env.TWOPERFORMANT_PASSWORD_B64);
  const userKey = b64(env.TWOPERFORMANT_USER_KEY_B64).trim() || null;
  return email && password ? { email, password, userKey } : null;
}
