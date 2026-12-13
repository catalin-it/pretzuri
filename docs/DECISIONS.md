# Product & technical decisions

These were decided by the founder. Agents must follow them and must not re-litigate them without the user.
Newest first within each section. Legal items should still be reviewed by a lawyer (see `LEGAL-QUESTIONS.md`).

## Positioning
- Price comparison for Romania. We sell nothing; we show shop offers for the same product with price history and
  alerts, and send the user to the shop. Default locale `ro`, also `en`. Prices in lei (RON).
- Data sources: affiliate feeds (2Performant and Profitshare, both from the start; founder has approved accounts)
  and direct XML/CSV feeds from partner shops (our documented format). **No scraping**, ever, without asking.

## Catalog & categories (2026-11-24)
- General catalog covering all domains. Our own category tree (2–3 levels, ~15 roots), seeded by migration and
  editable in admin. Detailed first: IT & electronics, home appliances, home/garden/DIY, health/beauty/perfume.
- Shop categories are mapped onto our tree through `category_mappings` (per merchant/source); unmapped categories
  are reported per import and handled in admin.

## Ranking (2026-11-24, P2B criterion, published on the "Cum ordonăm" page)
- Offers on a product page are ordered by **total price ascending** (price + shipping). Ties: in stock first, then
  merchant rating, then merchant name (as offered in the founder's choice; implemented in `product_offers()`).
- When a feed gives no shipping cost, the offer is ranked by its product price and shows the label
  "cost livrare nespecificat" (no guessed shipping).
- Promoted positions (when enabled) are shown separately and clearly marked "Promovat"; they never change the
  organic order. Monetization (CPC, promotions, affiliate commissions) exists in the schema but is **disabled**.

## Merchants (2026-11-24)
- Shops without an affiliate relationship appear only if they give us a direct feed; their offers use a plain
  link (no affiliate parameters). Affiliate offers are marked "Link afiliat" and use `rel="sponsored nofollow"`.

## Product matching (2026-11-24)
- Order: GTIN/EAN → brand + manufacturer code → title similarity (pg_trgm + Levenshtein) with thresholds stored
  in `settings` (auto 0.85, review 0.55 to start).
- An offer without a confident match becomes a **new canonical product, visible immediately**, and goes into the
  manual review queue; admin can merge it later. A false merge is worse than a duplicate.

## Accounts & price alerts (2026-11-25, Phase 4; agent decisions while the founder was away, review welcome)
- Sign-in: email code (6 digits) creates the account on first use; password is optional and can only be set/changed
  with a reauthentication code. All auth calls go through server actions (the browser never calls Supabase), with the
  server client created on the public API URL (cookie names) but fetching via `SUPABASE_INTERNAL_URL`.
- Price alerts compare the target with the product's lowest **total** price (price + shipping) among active offers
  that are not out of stock (same basis as the ranking). Fire when `price <= target`; after a notification, again only
  when the price drops below the last notified price or after 7 days. Changing the target or re-activating resets it.
  SQL `evaluate_price_alerts()` is authoritative; `src/lib/alerts/rules.ts` mirrors it for tests/UI.
- Delivery: pg_cron every 15 min -> outbox (`alert_outbox`, server-only) -> pg_net -> edge function `alerts-dispatch`
  (shared secret from NAS `.env`, copied into Vault by `remote-apply.sh`). 5 attempts, 30-day outbox retention.
  Dead push subscriptions (404/410) are deleted. Email texts in the profile locale (ro/en).
- Global "email alerts" switch in the profile; push is per alert. Unsubscribe link in every email = `/cont/alerte`
  (sign-in required); a tokenized one-click unsubscribe is an open item.
- Account deletion: typed confirmation (account email) + RPC `delete_my_account()` deleting the auth user (all user
  data cascades; DSA report rows keep the report without the reporter). Export: JSON built from the user's own rows
  (push subscriptions only as push-service origin, never keys/endpoints).
- View history: server-side upsert on each product page view of a signed-in user (after the response), 90-day
  retention (existing cron). Up to 10 push devices per account.
- Review reports (DSA notices) require sign-in for now (schema: `reporter_id`); see LEGAL-QUESTIONS.

## Admin (2026-11-25, Phase 5; agent decisions while the founder was away, review welcome)
- `/[locale]/admin/**`: server-rendered, `noindex`, `Cache-Control: private, no-store`; **404** for anyone who is not
  admin (layout + every page call `requireAdmin()`, every server action re-checks). The role is granted only by SQL
  for the first admin (`infra/nas/README.md`, "Admin access"); in the UI admins grant/revoke others, never themselves.
- **TOTP step-up is mandatory in the web UI**: an admin without an aal2 session is sent to `/admin/mfa` (enroll the
  first TOTP factor, or enter the code). DB side, `admin_guard()` requires aal2 when the admin has a verified factor
  (aal1 accepted only while no factor exists, e.g. SQL-only use). Plain RLS writes (merchants, feed sources) check
  only `is_admin()`; the web enforces aal2 for them.
- Multi-table admin operations are SECURITY DEFINER RPCs `admin_*` (migration 0020): `admin_guard()` first, one
  transaction, a `moderation_log` row. Merchant/feed CRUD uses RLS + a log row; feed URLs (tokens) are never logged.
- **Merge** (queue "accept" or manual by id/slug): the candidate/target survives (normally the older product). Moves
  offers (`match_method = 'manual'`), price history, favorites, price alerts (+ pending outbox rows), view history,
  images, promotions; on unique conflicts the survivor's row wins (view time = latest). GTINs = union; survivor
  fields win, gaps filled from the source. Old slug (and slugs that pointed to it) → 301 to the survivor. Source:
  `status = 'merged'`, `merged_into`; its "distinct" pairs move to the survivor; its open queue items close as
  `merged`, and it is replaced by the survivor in other items' candidates.
- **Reject** closes the item and stores `product_distinct` pairs for all its candidates. **Split** moves selected
  offers (never all) to a new product (given title or the first offer's; brand/category copied; GTINs of the moved
  offers move with them), marks the pair distinct and closes open queue items of those offers as `split`.
- Category mapping: assigning sets the category only on products that have none (never overwrites); unmapping
  leaves products as they are.
- Reviews: reject/remove and DSA notice decisions need a statement of reasons (10–2000 chars), stored on the
  review/report (shown to the author) and logged. Removing a review via a notice settles its other open notices.
- Settings: only the known keys are editable, validated with zod and again in SQL (`admin_setting_valid`);
  `match_review < match_auto` enforced. User list shows e-mail, dates and counts only; no editing of personal data.

## Reviews (2026-11-24)
- Merchant reviews: only logged-in users, **pre-moderated** (visible after admin approval), "Raportează" button
  (DSA notice), moderation log with statement of reasons.

## Hosting (2026-11-24)
- Docker on the shared Synology NAS 192.168.0.111; later own domain + VPS for PROD, so everything stays portable
  (docker compose + env). Compose projects `pretzuri-dev|prod` (+ `-web`, `-worker`) in `/volume1/docker/pretzuri-*`.
- **DEV runs only while we work** (`infra/nas/dev-up.sh` / `dev-down.sh`); **PROD runs permanently** (not deployed
  yet; only on explicit request). RAM on the NAS is tight (~2.5 GB free of 12 GB on 2026-11-24).
- **No unnecessary containers:** the web container publishes its port directly (no edge/redirect nginx).
  HTTP→HTTPS redirect is Cloudflare "Always Use HTTPS".
- Hosts (env only): PROD `pretzuri.it-ist.ro` + `api-pretzuri.it-ist.ro`; DEV `dev-pretzuri.it-ist.ro` +
  `api-dev-pretzuri.it-ist.ro`. Cloudflare DNS + DSM Reverse Proxy.
- Host ports (127.0.0.1 only, checked free on 2026-11-24; 8310 is taken by another app):
  DEV web 3400, API 8400, pooler 54342/54343 (optional), Mailpit UI 8425 (LAN);
  PROD web 3500, API 8500, pooler 54352/54353 (optional).
- Feed worker limits: 768 MB RAM, low `cpu_shares` (256), no published ports. The Synology kernel has no CFS quota
  support, so hard CPU caps (`cpus:`) are impossible there (2026-11-25); the worker processes one job at a time and
  builds run with `nice`. On a VPS later, add `cpus: 1.0`.
- Realtime is off (no chat/live features): saves RAM on the NAS. Re-enable with `COMPOSE_PROFILES=realtime`.
- DNS: the `it-ist.ro` zone is at ClouDNS, not Cloudflare (found 2026-11-25). Cloudflare proxy + "Always Use HTTPS"
  require moving the zone to Cloudflare (recommended, user action) — see `infra/nas/README.md`, "Public access".
  Rate limiting uses `CF-Connecting-IP`; DSM rules accept only Cloudflare IP ranges so the header cannot be forged.
- SMTP: Mailpit on DEV; an SMTP provider on PROD (to be chosen; free tier, no paid services).

## Queue & scheduling (2026-11-24)
- pg-boss (MIT) runs the import jobs. pg_cron does DB-side scheduling: it writes due feeds into
  `import_requests`, which the worker moves into pg-boss. pg_cron never writes into pg-boss internal tables
  (their schema is versioned by pg-boss).

## Feed import (2026-11-25)
- Network column maps are defaults with several accepted spellings per field (`worker/src/adapters/*.ts`,
  documented in `docs/FEED-FORMAT.md`), overridable per source via `feed_sources.options.field_map`. 2Performant
  fields partly confirmed from its public feed guide; the affiliate-export columns and the Profitshare tags are not
  verified (docs behind login) → check the first real feed of each network and adjust the map, not the code.
- Network affiliate links are stored unchanged in `offers.affiliate_url`; dropped for non-affiliate merchants.
- SSRF policy: feed URLs only `http(s)`; every hop (max 5 redirects) is resolved and refused if any address is
  private, loopback, link-local, CGNAT, multicast or reserved (IPv4 + IPv6, incl. mapped/NAT64); the check runs in
  the socket `lookup`, so DNS rebinding has no window. Idle timeout 60 s, size cap `settings.feed_max_bytes` on the
  decompressed stream, gzip by header / `.gz` / magic bytes. XML: saxes, DOCTYPE rejected (no XXE).
- Sample feeds: `https://fixtures.invalid/<name>` (or `fixture:<name>` in code/tests) reads `worker/fixtures/<name>`
  from the image, only with `WORKER_ALLOW_FIXTURES=1` (DEV env file). `.invalid` never resolves, so the URL passes the
  `feed_sources.url` check without a schema change and is inert anywhere fixtures are off.
- Existing offers keep their product on later runs (no re-matching each run); only new offers are matched.
  Title scores are computed in the worker (pg_trgm only retrieves candidates), with a numeric/variant guard:
  different capacity/model number/RAM or variant word (Pro, Ultra, EDP/EDT, ...) is never an automatic match.
- `price_history` gets a row for every new offer and when price, shipping or availability changes (also on
  reactivation). Expiry is skipped (run `partial`) when valid rows < `feed_min_ratio` × previous count; such a
  run does not lower the baseline.
- The `feed_worker` password stays on the NAS: the role gets a SCRAM verifier computed in the worker image
  (the DB logs DDL), the connection string lives in `worker/worker.secret.env` (mode 600).

## Product image cache
- Shop images are never hot-linked (CSP `img-src` allows only self + Supabase). A separate pg-boss queue
  `image-cache` (singleton, low priority) is queued after each feed job, every 15 min and 20 s after start, and
  runs alongside feed imports (0.48.1; between imports it stalled a long feed queue ~10 min per shop); a run that
  still cached pictures starts the next one, and at most one image job waits in the queue. Products with `image_path` null and an active offer with `image_url` are processed
  in pages of `image_batch` (max 10 pages per run), 4 workers, per-host gate (`image_host_concurrency` 2,
  `image_host_delay_ms` 300). Download reuses the feed downloader (SSRF guard on every hop, redirects) with
  `image_max_bytes` 5 MB; the type is sniffed from the magic bytes (jpeg/png/webp/gif; SVG refused), decoded with
  sharp (40 MP input cap, 1 thread, cache off), EXIF-rotated, fitted into 600x600 without enlarging, WebP q78,
  metadata dropped. Object `p/<product_id>/<sha256-16>.webp` in the public bucket (2 MB, image/webp only), then
  `products.image_path` + a `product_images` row. All thresholds are in `settings` (`image_*`).
- Failures are recorded per offer (`offers.image_fail_count`, `image_last_error`, `image_checked_at`); after
  `image_max_failures` (3) the offer is skipped, another active offer of the product is tried instead. A trigger
  resets the counters when the feed changes `image_url`.
- Upload path: the Storage API (`http://storage:5000`, compose network, not through the public gateway) with the
  service_role key. Chosen over writing `storage.objects` + files directly (bypasses Storage's metadata and would
  need file-system access) and over a custom JWT role (Storage switches to the claimed DB role, which needs extra
  grants for the authenticator). The key is the only extra secret: `deploy-worker.sh` reads `SERVICE_ROLE_KEY` from
  `supabase/.env` on the NAS inside the remote script and appends `STORAGE_SERVICE_KEY` to `worker.secret.env`
  (mode 600); it is never printed, committed or logged (error bodies are scrubbed). Without it the job stays off.
  Residual risk: a compromised worker holds a key that can write all Storage buckets; revisit when more buckets or
  private files exist (then a dedicated Storage role or a small upload endpoint).
- RLS: `storage.objects` has one policy, public SELECT on bucket `product-images`; no insert/update/delete policy,
  so clients cannot write (anon POST returns 400).
- DEV: with `WORKER_ALLOW_FIXTURES=1`, `https://fixtures.invalid/img/<name>` maps to `worker/fixtures/images/<name>`
  and `*-test.example.ro` image URLs get one of the `sample-*` images by URL hash (no network). Inert elsewhere.
- libvips (LGPL-3.0) ships inside sharp's prebuilt binary package, dynamically linked and replaceable: recorded as
  a conscious exception to the "no LGPL" policy in THIRD_PARTY_NOTICES (we do not modify or statically link it).

## QA pass 0.3.1 (2026-11-25; agent decisions while the founder was away, review welcome)
- Romanian prices are written "2.499,99 lei" (ICU prints "RON" for ro-RO; `formatPrice` replaces the currency
  symbol for RON/ro). English keeps "RON 2,499.99". Alert emails keep "<amount> lei" in both languages (unchanged).
- Setting a password: GoTrue only checks its reauthentication nonce for sessions older than 24 h (a fresh or stolen
  session could change the password with any code). The code is now the normal 6-digit email code and is verified
  by the server action (`verifyOtp`) before `updateUser({ password })`. GoTrue allows one code per address per
  60 s, so asking for it within a minute of signing in shows the "too many attempts" message.
- Unknown URLs under a locale go through `[locale]/[...rest]` (calls `notFound()`): Next's prerendered
  `_not-found` shell has no CSP nonce and its scripts were blocked.
- E2E runs inside a throw-away Playwright container on the NAS (`infra/nas/e2e.sh dev [spec]`) because DEV has no
  public DNS yet; not testable there: service worker install / Web Push (need HTTPS), real SMTP delivery.

## PROD start (2026-11-25, founder)
- PROD runs on the same NAS (`pretzuri-prod`, `-web` on 127.0.0.1:3500, gateway 127.0.0.1:8500, `-worker`).
- DNS stays at ClouDNS (no Cloudflare): DSM reverse proxy + Let's Encrypt; GoTrue rate-limits on `X-Real-IP`.
- SMTP: Brevo free tier (`smtp-relay.brevo.com:587`, sender `noreply@it-ist.ro`); credentials only on the NAS.
- `NEXT_PUBLIC_NOINDEX=true` until real feeds and the operator data in the legal pages exist.
- Demo catalog: the DEV sample shops/feeds (fixtures, `WORKER_ALLOW_FIXTURES=1` in `worker-prod.env`) are copied to
  PROD so the site shows something. Remove them (and set the flag to 0) when real feeds are connected.

## Versioning
- Semver in `package.json`, starting at 0.1.0. Changelog in code (`src/lib/changelog/entries.ts`, en + ro).

## Legal & compliance (2026-12-01; agent decisions on the founder's request, review welcome)
- Operator: a private individual (persoană fizică), free service, no payments. **Founder decision (2026-12-01): no
  name, address or email is published.** The legal pages show the status and a link to `/contact`; the operator's
  identification data is given on request through the contact form, reason mandatory (min. 20 chars). The form is
  also the GDPR, DSA (art. 11/12/16), authority, complaint and security contact (`security.txt` points to it).
  Requests: `contact_requests` (migration 0034, anon insert only via rate-limited RPC, admin read/handle at
  `/admin/contact`, purged 12 months after handling). The operator answers by email by hand. Legal risk recorded in
  LEGAL-QUESTIONS #15.
- No cookie banner: only strictly necessary cookies/storage (inventory on `/cookie-uri`). Any analytics needs a consent
  mechanism first (no ANSPDCP exemption for audience measurement).
- New public pages: `/cookie-uri`, `/informatii-legale` (Law 365/2002 identification, DSA art. 11/12 contact point,
  art. 16 notice by email without an account, consumer-protection links). Footer links them plus ANPC.
- The "draft" banner is removed from privacy/terms; legal pages show "last updated" from the `updated` message key.
- Accounts are 16+ (stated at sign-in, in terms and privacy); no age verification.
- No paid affiliate account is activated before the operator form/taxation question (LEGAL-QUESTIONS #13) is answered.
- Analysis and PROD checklist: `docs/legal/COMPLIANCE.md`; art. 30 register and breach/DSR/DSA procedures:
  `docs/legal/GDPR-RECORDS.md`.

## Review against the "full spec" prompt (2026-12-04; agent decisions while the founder asked for non-stop work, review welcome)
- The spec's web scraper (JSON-LD extraction, User-Agent rotation) is **not built**: AGENTS rule 5 forbids scraping
  without the founder's explicit approval, and UA rotation is evasion. Data stays feed-only (affiliate + direct).
- No `vector(1536)` embeddings: they need a paid API or a heavy local model; GTIN -> brand+MPN -> pg_trgm already
  covers matching. Revisit with measurements (pgvector + a small local model) if the match queue grows.
- No affiliate URL template per store: network feeds already carry the tracked link (`offers.affiliate_url`), and
  `/go` picks it; a template would duplicate that. Supabase Realtime for live prices is not used: prices change at
  feed-import cadence (hours), so SSR on each request is already fresh.
- Navigations stay network-only in the service worker (not stale-while-revalidate): a stale cached price is worse
  than an offline page for a price comparator.
- Price history chart: full history (up to 5 years; price_history is change-only so this stays small), client-side
  period selector, default 3 months. Average = mean of the daily lowest price over the period.
- Contact notifications: one summary email per dispatcher run to `CONTACT_NOTIFY_EMAIL` (NAS env), with ids,
  categories and times only; the requester's name/email/text stay in the database (/admin/contact).
- `register_click` still accepts `p_is_bot` from any anon caller: fixing it needs a server-only credential for the
  web container (a decision on secrets). Harmless while CPC is disabled; must be done before CPC.

## Domains (2026-12-05, founder)
- PROD moves to `pretzuri.ro` (API `api.pretzuri.ro`), DEV to `dev.pretzuri.ro` (API `api-dev.pretzuri.ro`;
  agent choice: one level under the apex so one wildcard certificate covers all hosts). `www.pretzuri.ro` gets a
  301 to the apex in `src/proxy.ts` (host taken from `NEXT_PUBLIC_SITE_URL`, nothing hard-coded).
- DNS at Cloudflare (founder): PROD site hosts `pretzuri.ro` / `www` proxied, API and DEV hosts DNS only (GoTrue
  rate limit needs the real client IP in `X-Real-IP`). Cloudflare: Full (strict), Always Use HTTPS off (app redirects,
  LE renewal over HTTP), Email Obfuscation and Rocket Loader off (CSP). Certificate: one Let's Encrypt cert in DSM
  for all five hosts.
- The mail sender stays `noreply@it-ist.ro` until `pretzuri.ro` is authenticated at the SMTP provider
  (SPF/DKIM/DMARC); then switch `SMTP_ADMIN_EMAIL` / `VAPID_SUBJECT` in `infra/nas/env/*.env`.

## Sign-in, staff and maintenance (2026-12-05, founder request; modelled on licitatzii)
- Language: Romanian always default (`localeDetection: false`), RO/EN switch in the header, no `NEXT_LOCALE` cookie.
- Sign-in: password is the default view; links to reset, email-code sign-in and sign-up (`?mod=cont-nou|resetare|cod`).
  Sign-up = email + 16+/terms checkbox -> code -> password + confirm. Reset = code + new password. The code check and
  the password change happen in ONE server action (`verifyCode` with a password), so a session alone can never set a
  password. Code sign-in and reset never create accounts and answer the same for unknown addresses. Terms acceptance
  time is stored in the auth user metadata (`terms_accepted_at`).
- Staff roles (0037): `admin` (everything) and `moderator` (reviews, DSA notices on reviews, contact requests,
  dashboard counters). One role per user. TOTP stays mandatory for all staff (web: aal2; DB: `staff_guard()`).
  `/admin/staff` (admins): add by e-mail (account must exist), change role, remove; reason required (5-500 chars),
  logged in `moderation_log` (`staff_role`); never on yourself; never removes the last admin.
- Maintenance mode (0037): one row `site_maintenance` (message ro/en, optional start/end), set in
  `/admin/maintenance`. Public pages answer 503 + `Retry-After` with the message from `src/proxy.ts` (status cached
  10 s; fails open if the DB is unreachable). `/admin`, sign-in and `/cont` keep working; `/go`, `/api` and the
  worker are unaffected. The site comes back by itself at the end time (no job needed).

## Rendering and payload (2026-12-05, agent)
- The client gets only the message namespaces that client components use (`CLIENT_NAMESPACES` in
  `src/i18n/client-messages.ts`); a unit test scans `"use client"` files and fails when one is missing. Server
  components keep the full catalog. Effect: ~40% less HTML per page.
- 404s from `notFound()` are served by Next 16 as an empty error shell (status 404 + `noindex`); the page is drawn on
  the client from the inlined RSC payload. This is framework behaviour (`getErrorRSCPayload`), also with a static
  root layout + `app/not-found.tsx` (tried, no change), so we keep the current structure.
- One-click unsubscribe (0038, 0.8.0): every price alert has a random `unsubscribe_token` (uuid v4). Alert emails
  carry `List-Unsubscribe: <https://<site>/api/alerts/unsubscribe?t=…>` + `List-Unsubscribe-Post:
  List-Unsubscribe=One-Click` and a footer link to `/<locale>/alerte/dezabonare?t=…`. Opening a link never changes
  anything (mail scanners prefetch); the POST (mail client) or the page button turns off only that alert and drops
  its pending outbox rows. No sign-in, no new secret; the token reveals no account data. The page is exempt from
  maintenance mode. A notification already being sent (`sending`) when
  the alert is turned off is still delivered (at most one more message; accepted).

## Search matching (2026-12-06, agent)
- A product matches a query by (1) websearch full-text, or (2) every word as a prefix (letters-only words of 2+
  characters; numbers exact; punctuation splits words), or (3) only when 1 and 2 find nothing in the category (user
  filters ignored, so list and facets agree), pg_trgm word similarity >= 0.4 against the title (typos, indexed `<%`
  with the threshold set on the function). Queries with operators (a quoted phrase, `-word`, `or`) use only (1).
  Query capped at 200 characters in SQL. Relevance = full-text rank + prefix rank + word similarity; described on
  "Cum ordonăm" (Listări și căutare). This orders SEARCH results only; offer ranking on product pages is unchanged.
- Re-measure at 20k+ products (6-26 ms on DEV now); Meilisearch only if measurements require it (stack notes).

## DSA notification emails (2026-12-06, agent; wording pending lawyer review, LEGAL-QUESTIONS 17)
- Triggers queue rows in `notification_outbox` (0040): `dsa_receipt` when a signed-in user reports a review,
  `dsa_decision` when staff decide the report (open -> actioned/dismissed), `review_decision` when a review becomes
  rejected/removed. alerts-dispatch sends them (same SMTP and kick as price alerts); texts in the recipient's profile
  language; each email names the shop, the reason, the decision text written by staff, states that a person decided
  (no automated means) and lists redress: re-review via `/contact` with the reference, art. 21 out-of-court bodies,
  courts. Rows keep a snapshot (shop name, reason, decision) and are deleted 180 days after sending/failing.
- Staff can read the queue (RLS `is_staff()`); users cannot (they get the email). Without SMTP rows stay pending and
  are retried by the 15-minute cron kick. Fixes (0041, after code-reviewer + security-gdpr review): up to 12 attempts
  with a 10 min x attempts backoff (~11 h) before `failed`; recipients without an address are `skipped`, not `sent`;
  the author's email says whether the decision followed a report (art. 17(3)(b)), the scope (permanent, all
  visitors) and the ground ("illegal content (as reported)" when that was the report reason); the reporter's email
  says whether the review was actually removed; retention counts from sending; feed shop names are stripped of
  control characters; the staff form warns that the decision text is emailed (no reporter details).

## Price drops (2026-12-08, agent; review welcome)
- A product is a "price drop" (home page, `/reduceri`) when its offer with the best total price costs at least 1% less
  than `offer_lowest_30d` (our lowest price of that offer in the 30 days before the current price period, or the
  days tracked if fewer), the current price period started in the last 30 days, and the offer is not out of stock.
  The shop's `old_price` is never used (same rule as the product page, DECISIONS "Omnibus"). Only the best-priced
  offer counts, so a drop at an expensive shop is not advertised when another shop is cheaper.
- Order: newest drop first (default), or percentage, or price; no payment influences it; described on "Cum ordonăm"
  (section "Reduceri"). Only the unfiltered first page is indexable.
- `history_days` (product page and drops) = days tracked before the current price period (the window
  `offer_lowest_30d` reads), no longer days since first seen. Ordering of offers is unchanged.
- `recent_price_drops` is kept until PROD runs a web app that no longer calls it; drop it in a later migration.
- A cheaper offer that is out of stock still blocks the drop (same rule as offer ranking: total price first), so we
  never advertise a deal that is not the first offer on the product page. Sort "price" uses the price shown on the card.
- "Tracked N days" counts from the offer's first history row (never earlier than `first_seen_at`), so it cannot
  overstate our data. `price_drops` filters cheaply first (current-price row in the last 30 days, active shop/product,
  no cheaper live offer) and only then reads the history functions; computed per request (DEV: ~20 ms). Re-measure
  with real feeds; cache it (pg_cron table or Next revalidate) if it gets slow.

## Search suggestions (2026-12-08, agent; review welcome)
- `GET /api/search/suggest?q=&locale=`: up to 6 products from `search_products` (relevance, same matching as
  `/cautare`, so suggestions never disagree with the results page) + up to 3 categories whose name has every query
  word as a prefix (diacritics ignored, matched in the app on the cached category tree). 2-100 characters; public data
  only, the query is not logged or stored; `Cache-Control: public, max-age=60`, `X-Robots-Tag: noindex`.
- UI: WAI-ARIA 1.2 combobox with list autocomplete, 200 ms debounce, stale responses dropped (AbortController + query
  check). Enter without a highlighted option submits the form as before; no JavaScript = the plain form.
- Reuse check: downshift and @headlessui/react (both MIT) do this; not used, to avoid a dependency for one ~150-line
  component.

## Merchant delivery info (2026-12-08, agent; review welcome)
- The merchant page shows delivery facts computed from the shop's active offers on Pretzuri (`merchant_shipping_stats`,
  0043, RON offers only): free-delivery share among offers that state a cost, paid cost range, offers without a stated cost, and the
  delivery time stated most often. Labelled as feed data to check on the shop's site; nothing is estimated (same rule
  as offers: unknown shipping stays unknown). The shop's own `shipping_info` text is still shown above it.
- `shipping_days` values that are a working-day range ("1-3", "2 – 4", "1") are shown with their unit and plural;
  any other text is shown as sent ("livrare: 24h").

## Category landing text (2026-12-08, agent; review welcome)
- Category pages show a generated summary from catalog facts (product count, shop count, price range) on the
  unfiltered first page, and the meta description carries the product count. No written marketing copy: invented
  texts per category would need the founder's content and review; a `intro_ro/intro_en` column can be added later.

## Alert email digest (2026-12-08, agent; review welcome)
- Opt-in per user (`profiles.alert_email_digest`, default off; the toggle is disabled while email alerts are off).
  When on, the email part of each triggered alert waits until the next 08:00 Europe/Bucharest after it fired
  (`alert_digest_due`); push stays immediate. Evaluation (when an alert fires, re-notify rules) is unchanged.
- The dispatcher sends one email per user per batch: one alert = the regular email (with RFC 8058 one-click
  unsubscribe); several = a digest listing each product with its own "turn off this alert" link, newest row per
  alert. The digest's List-Unsubscribe header points to the account's alerts page (one header cannot turn off several
  alerts; no one-click POST for digests). Claims are ordered by user so a batch normally holds a whole digest; a
  digest larger than one batch (50 rows) is split into two emails (accepted).
- The email opt-out (email alerts switch, the alert's email channel, the alert being active) is re-checked when the
  email is sent, so turning something off before 08:00 stops the digest item.
- Waiting does not use up attempts (`defer_alert_email` gives the attempt back, only when the push part succeeded); the cron only kicks the dispatcher
  when something is due. Digest delay is at most ~24 h; the outbox keeps rows 30 days.

## Sitemap index (2026-12-08, agent; review welcome)
- `/sitemap.xml` is a sitemap index (route handler, `src/lib/sitemap.ts`; Next 16's `generateSitemaps` does not write an index):
  `/sitemap/pages.xml` (static pages, categories with products, active shops) and `/sitemap/products-<n>.xml`, one
  per 20,000 products with offers (ordered by id; each URL per locale with hreflang alternates plus x-default = ro, as in the pages' head, so at most 40,000
  URLs per file). Files past the end and unknown names are 404. While NOINDEX the index is empty and parts are 404.
- PostgREST caps every response at `PGRST_DB_MAX_ROWS` (1000), so the old single sitemap listed at most 1000
  products despite its 20k limit, and the price history chart could miss recent rows for products with more than
  1000 price changes. Both now read in 1000-row pages; the price history reads newest first (so the 20k-row cap
  drops the oldest rows) and returns them oldest first.
- Audit of other reads (0.16.2): the GDPR export reads favorites, view history (90 days, no count cap) and review
  reports with `fetchAllRows` (`src/lib/supabase/fetch-all.ts`, stable order + `.range`, throws instead of returning
  a partial list). Not changed: price alerts (DB cap 100), the account lists (favorites 500, history 200 newest: UI
  views; the export is complete), admin lists (paginated or capped on purpose), `category_tree` (~100 rows), the
  feed worker (direct SQL, no PostgREST).

## Performance budget (2026-12-08, agent; review welcome)
- Measured on DEV 0.16.2 (demo catalog): HTML 13-16 KB gzip per page (55-65 KB raw; dynamic, `no-store` because
  prices must be fresh and the CSP nonce is per request); JS ~245 KB gzip for all chunks of home + product;
  `/_next/static` is `public, max-age=31536000, immutable`; product images are WebP from Storage (~3 KB,
  `max-age=31536000`, paths are content-hashed). Budget to keep: HTML <= 30 KB gzip, JS <= 300 KB gzip per page.
- Fixed: the product page's main image (the LCP element) was `loading="lazy"`; now eager with
  `fetchpriority="high"`. The first 4 cards of a listing load eagerly (no high priority, so they do not compete).
  The layout calls React `preconnect()` for the Storage origin, which React sends as an HTTP `Link: rel=preconnect`
  header.
- Not done: next/image (needs remotePatterns per environment; images are already resized WebP at import).
- Re-measured on DEV 0.39.0 (after brand pages, merchant stats, drop categories, sparklines): HTML 12-19 KB gzip,
  JS 230-236 KB gzip per page, warm server time 60-200 ms (home 135-200 ms with the 60 s drop-categories cache).
  Enforced since then by E2E spec 15 (HTML <= 30 KB, JS <= 300 KB gzip, server <= 3 s per key page, after a warm-up).

## Feed health (2026-12-08, agent; review welcome)
- Admin-only section on /admin and the feed page, computed in the app from the last 10 `feed_runs` per source
  (`src/lib/admin/feed-health.ts`); no new table or RPC. Signals: `failed` (newest finished run failed), `late`
  (active and `next_run_at` more than 1 h ago, or a run "running" for over 2 h: the worker is probably down or crashed), `never` (active, no runs),
  `drop` (newest ok/partial run read < 70% of the median of up to 5 previous ones, median >= 50 rows), `invalid`
  (> 10% invalid rows), `unmapped` (newest parsed run left categories unmapped). failed/late are red, the rest amber;
  red rows first. Success rate = finished runs that did not fail (not_modified counts as success). The trend uses
  rows_read of ok/partial runs only. Thresholds are operational hints, adjustable in code.
- No email/push to the admin for these signals yet (would need a new notification type); revisit when real feeds run.

## Search synonyms (2026-12-08, agent; review welcome)
- Table `search_synonyms` (groups of 2-12 equivalent terms; public read, admin writes via `admin_save_synonyms` /
  `admin_delete_synonyms`, aal2, logged in moderation_log), edited at `/admin/synonyms`. A query word that equals a
  term (or starts with a `term*` prefix) is expanded to every term of its groups, only in the PREFIX path of search
  (`search_prefix_tsquery`, migration 0045); full-text and the typo fallback are unchanged. The suggestions and
  facets use the same function, so they agree with the results page.
- Prefixes are explicit (`telefo*`), never implied, because Romanian stems collide ("mobil*" = phones and furniture).
  Phrases of 2-4 words are supported since 0050 (see "Phrase synonyms").
- Starter groups (agent choice, edit freely): telefo*/smartphone*, televiz*/tv, laptop*/notebook*,
  casti/castile/headphones/headset*, imprimant*/printer*, boxa/boxe/difuzor*/speaker*, ceas/ceasuri/smartwatch*.
- Synonyms change which products MATCH a search, equally for every shop; they never change offer ranking. The
  "Cum ordonăm" page (Listări și căutare) mentions them (P2B transparency).

## JSON-LD (2026-12-08, agent; review welcome)
- Checked every ld+json block on DEV (home, category, product, merchant). Product JSON-LD is built by
  `productJsonLd` (`src/lib/product-jsonld.ts`): emitted only with active offers (Google's Product snippet needs
  offers, review or aggregateRating; we have no product reviews); `AggregateOffer` low/high = item prices (schema.org
  Offer.price excludes shipping; the visible offers list shows the item price), `priceCurrency` RON (other currencies
  are rejected at import), `gtin` only when 8/12/13/14 digits; `mpn` is not emitted (we store only the normalized
  form). The visible headline range keeps using totals with shipping (ranking basis).
- Merchant pages get the visible breadcrumb + BreadcrumbList. No Organization JSON-LD for Pretzuri (the operator is a
  private individual, no public identity yet) and no AggregateRating for shops (Google restricts review snippets for
  organizations; to be checked against current Google docs before adding).
  No SearchAction (Google retired the sitelinks search box in 2024).

## Accessibility checks without axe (2026-12-08, agent; review welcome)
- axe-core is MPL-2.0 (rule 13), so the checks are our own: `tests/unit/contrast.test.ts` computes WCAG contrast of the
  design tokens (text 4.5:1 on every background token, white on accent, UI parts 3:1); `tests/e2e/14-keyboard.spec.ts`
  tabs through public, compare and account pages (visible element + focus indicator on every stop, focus moves, no
  positive tabindex) plus the existing skip-link and combobox tests. `--border` went from #8a96a3 (2.78:1 on
  --surface) to #808c99 (3.16:1).
- The header Categories menu stays a native `<details>` (works without JavaScript); `DismissableDetails` adds Escape
  (focus back on the summary), outside click and close-on-navigation.

## Listing availability filters (2026-12-08, agent; review welcome)
- "Doar în stoc" (`in_stoc=1`): the product has an active offer with availability `in_stock` or `limited`
  (preorder/unknown/out_of_stock do not count). "Transport gratuit" (`transport_gratuit=1`): an active offer with
  `shipping_cost = 0` (null = unknown, not free). Only the value 1 turns a filter on.
- With a shop filter, every offer-level condition must hold for the SAME offer (free shipping AT that shop). The
  card's "de la" price stays the product's lowest price over all offers (not only the matching ones).
- Counts next to the filters come from `search_facets` over the unfiltered set (query + category), like brands and
  shops. Filters never change ordering (ranking unchanged; "Cum ordonăm" needs no update).

## Shop products on the merchant page (2026-12-08, agent; review welcome)
- `/magazin/[slug]` lists the shop's active offers of active products (`getMerchantProducts`: offers + embedded
  product, RLS public read, no new RPC), 24 per page (`?pagina=N`, past the end redirects to the last page), cheapest
  first. Each card shows THIS shop's offer price and its shipping (free / + cost / nothing when unknown), "out of
  stock" when so, and "Compare N offers" linking to the product page, where the official offer ranking applies.
- No filters or search on this list for now (the search page already filters by shop). A shop with two offers for
  the same product shows two cards (rare; accepted).
- PostgREST answers 416 (PGRST103) for an offset past the end when an exact count is requested: handled by counting
  and redirecting.

## Similar products (2026-12-08, agent; review welcome)
- `similar_products(p_product_id, p_limit)` (migration 0047, security invoker): active products with offers in the
  SAME category whose normalized title passes pg_trgm `%` at 0.2 (GIN index; a shared category alone is not
  enough), then offer count; up to 6 on the page. Products without a category get none.
- Shown in its own "Produse similare" section after the description, as regular product cards (lowest price, compare,
  favorite). It is never part of the offers list and never paid; offer ranking is unchanged.

## Share button (2026-12-08, agent; review welcome)
- Product pages get a "Distribuie" button: `navigator.share({ title, url })` where the Web Share API exists, otherwise
  the canonical URL is copied to the clipboard and announced in a `role="status"` line. A cancelled share sheet
  does nothing. No third-party share widgets or scripts, no tracking parameters in the shared URL (GDPR, rule 8).
- Rendered only after hydration (it needs JavaScript), so no dead button without JS.

## Feed health alerts (2026-12-08, agent; review welcome)
- "Red" = the admin panel's tone "bad" (`src/lib/admin/feed-health.ts`): the newest finished run failed, or an active
  feed is late (next run over 1 h overdue with nothing running) or stuck ("running" over 2 h). Drops, invalid rows and
  unmapped categories stay yellow on the panel and send no email. `feed_health_flags()` (migration 0048) mirrors the
  TS rules; change both together.
- `check_feed_health()` (pg_cron, every 15 min) writes a row to `feed_health_alerts` only on a state change (red /
  recovered / deactivated while red), so a feed that stays red sends one email. Only active feeds of active shops are
  watched. Feeds already red when 0048 ships are recorded as notified (no burst on deploy).
- alerts-dispatch sends one summary email per run to the operator inbox `CONTACT_NOTIFY_EMAIL` (same inbox as contact
  requests; no new env var). It carries shop and feed names, reasons and admin links only. Unsent rows are retried by each
  check for 7 days.
- Not in notification_outbox: that queue is per-user (`user_id not null`, address from auth.users); operator emails
  follow the contact-notification pattern instead.
- Accepted (review): two overlapping dispatcher runs could send the same summary twice (read, send, mark; same as
  contact notifications). Rare and harmless for an operator inbox; claim with `skip locked` if it ever matters.

## Zero-result searches (2026-12-08, agent; review welcome)
- When a search text finds no product at all (`search_facets` total, i.e. before filters; page 1), the search page
  calls `record_search_miss` after the response. The database normalizes the text (`norm_text`, spaces collapsed) and
  stores only `(day, text, hits)` in `search_misses`. No account, IP, session, user agent or time of day.
- Texts that could be personal data are never stored: containing `@`, a URL or domain, a run of 6+ digits once
  spaces/dots/dashes/slashes between digits are removed (phones, CNP, IBAN, cards, order numbers; "s24 512gb 5g"
  stays), shorter than 2 or longer than 60 characters. Search texts are otherwise free text;
  the privacy policy asks people not to type personal data, and the list is visible to staff only.
- The function re-checks that the text finds nothing, caps new texts at 2000 a day, and rows are purged after 90 days
  (pg_cron). Legal basis: legitimate interest (improving search), stated in the privacy policy. LEGAL-QUESTIONS 18.
- Shown on /admin/synonyms (top 50 over 30 days) so synonym groups can be added where people actually search.
- Accepted (review): anyone can call `record_search_miss` with junk texts that find nothing, inflating counts or
  filling the 2000-a-day cap; crawlers hitting `/cautare?q=` are counted too. Aggregate only and staff-only, so the
  harm is a noisier list; add a server-only credential or rate limit if it becomes a problem.

## Phrase synonyms (2026-12-08, agent; review welcome)
- A synonym term may be a phrase of 2-4 words (migration 0050; first word 2-30 characters, others 1-30, `*` allowed
  at the end of any word, at most 60 characters). A phrase term matches products whose text has ALL its words, in any
  order, like the rest of the prefix path.
- In a query, the longest run of consecutive words equal to a phrase term is replaced by "(the same words, each with
  its own expansion) OR (every term of the group)", so results only grow compared with 0045. A single query word that
  is a term of a group also expands to the group's phrases.
- Behaviour change: spaces inside a term are now meaningful ("play station" is a phrase; before 0050 it was stored as
  "playstation"). Existing groups were single words, so nothing changed for them.
- Starter groups: placa video/placa grafica/gpu/graphics card; masina de spalat vase/masina spalat vase/dishwasher*;
  masina de spalat rufe/masina spalat rufe/washing machine*. Still prefix path only; offer ranking unchanged.

## Price alert variants (2026-12-08, agent; review welcome)
- `price_alerts.kind` (migration 0051): `target` (unchanged), `drop` ("la orice scădere de preț"), `stock` ("când revine
  în stoc"). Same price basis as before: lowest TOTAL price (price + shipping) of active offers not out of stock.
- What counts as a drop (conservative reading, agent choice): at least 1 leu AND at least 1 % below the reference.
  The reference is the price when the alert is created, switched to "any drop" or turned back on (channel edits keep
  it), then the last notified price; the threshold is rounded down to the ban, so the user hears only about new, lower prices; no 7-day repeat. Rises never move the reference up.
- "Back in stock" can be saved only while no offer is available (an "any drop" needs a current price); it notifies
  once when an available offer appears and then switches itself off.
- Reference and threshold are computed by the `price_alerts_kind` trigger (security invoker, client writes only);
  clients cannot set them. `price_alerts_reset_state` now resets only on client changes, because the evaluator moves
  the threshold of drop alerts. Server-side writes (evaluator, one-click unsubscribe, admin merge) pass through.
- Omnibus-neutral wording: no "reducere", "discount" or percentages in alerts; texts say "Preț mai mic" / "acum X"
  / "Înainte: Y (când ai setat alerta sau la ultima notificare)" — what the user saw before, not a shop's reference
  price. A digest that mixes kinds uses a neutral subject ("Alerte de preț: N noutăți").
- Admin merge moves alerts to the surviving product: drop/stock alerts are switched off there (their reference or stock
  state belonged to the old product); target alerts move as before. Pausing an alert drops its pending outbox rows.

## Price drops feed (2026-12-08, agent; review welcome)
- `/[locale]/reduceri/atom.xml`: Atom 1.0, the newest 50 drops of `price_drops` (all categories, sort "newest"), only
  items the page shows as a reduction (`omnibusDisplay`), with the page's exact Omnibus sentence ("Cel mai mic preț din
  ultimele 30 de zile: …"). Entry id = offer + price period start, so a new drop of the same offer is a new entry.
- Plain product links (no tracking parameters), no images, no personal data; linked from the page head
  (`rel="alternate"`) and with a visible link. Rendered per request, cached 15 min by clients (`Cache-Control`).

## Recently viewed on the home page (2026-12-08, agent; review welcome)
- Signed-in users see their last 8 viewed products ("Văzute recent") above the categories, from `view_history` (same
  data, purpose and 90-day retention as the account history page, covered by the privacy policy); nothing for
  signed-out visitors, nothing stored for them. Clearing the history removes the section.
- Backlog note: "shop rating next to each offer" was already in place (offers list shows rating + count and links to
  the shop; rating is the documented second tie-breaker in "Ranking", described on "Cum ordonăm").

## Admin click stats and price history CSV (2026-12-08, agent; review welcome)
- `/admin/clicks` (admins only): human and bot clicks per shop per day for 7, 30 or 90 days, share and a daily trend,
  for reconciliation with the affiliate networks. `admin_click_stats` (0052, security invoker, admin RLS) reads
  `click_daily` for rolled-up days and the raw clicks for days without any rollup row (today). Counts only.
- `rollup_clicks` (0053) now re-aggregates the last 7 finished days (idempotent upsert), so a missed cron night is
  filled in instead of being lost after the 30-day raw retention.
- Price history CSV: built in the browser from the chart's series for the period shown (no request, no tracking);
  columns `date,lowest_total_price_ron`, ISO dates and a decimal point in every language (machine-readable).

## Account alerts page filter and sort (2026-12-08, agent; review welcome)
- Filters: all, active, paused, notified (at least one notification sent: `last_notified_at` set). Counts per filter.
- Sorts: newest (default), closest to the target (relative gap of the current lowest price above the target; only
  active "target" alerts have one, "any drop" / "back in stock" / paused alerts follow in newest order), product A-Z
  (Romanian collation). Query params `stare` / `ordine` (unknown values fall back to the defaults); plain links,
  rendered on the server over the existing 100 newest alerts (no new query, no schema change).

## Favorites: price change since added (2026-12-08, agent; review welcome)
- `favorites.price_at_add` (0054) is `products.min_price` when the favorite is inserted, set by a trigger (a value
  sent by the client is ignored, an update keeps it). Existing favorites stay null and show nothing: we do not
  reconstruct a past price.
- `/cont/favorite` shows one muted line: "N lei less/more (P %) than when you added it (date)" or "same price".
  User-relative information, not a reduction claim (no was/now pair, no badge), so it is outside the Omnibus rule
  for announced reductions. Included in the GDPR export.

## Favorites sort and admin data-quality report (2026-12-08, agent; review welcome)
- Favorites sort (`?ordine=`): recently added (default), biggest drop since added (signed relative change; favorites
  without `price_at_add` or without a current price last), price low to high, product A-Z. Same pattern as alerts.
- `/admin/quality` (admins): counts of active products with at least one offer and no image / category / brand /
  GTIN+MPN, a list per issue (most offers first, 100 max) and active offers without a shipping cost per shop.
  RPCs `admin_quality_counts`, `admin_quality_products`, `admin_quality_shipping` (0055): security invoker plus an
  explicit `is_admin()` check, revoked from anon. The shipping report counts only visitor-visible offers (active shop, active product; 0056). Read-only: fixing stays in feeds, mapping and product editing.

## Offers freshness and category drops link (2026-12-08, agent; review welcome)
- Product page, under the offers: "Offers last updated from the shops' feeds on <date, time>" = the latest
  `last_seen_at` among the active offers (set by every import that still contains the offer), Romania time, 24-hour
  clock (`formatDateTime`). It adds that the final price is the one on the shop's site (we are a comparator).
  The latest, not the oldest: one line stays readable; feed health (admin) covers stale feeds.
- Category page: "N price drops in <category>" links to `/reduceri?categorie=<path>` (whole subtree, same RPC) only
  when N > 0 (one extra `price_drops` call with limit 1). The drops page dropdown keeps a deeper selected category.

## Brand pages (2026-12-08, agent; review welcome)
- `/brand/<slug>` (brands.slug) lists the brand's listed products (active, with an active offer) with the normal
  listing (sort, price filter, pagination; default sort "most offers", like categories). 404 when the brand has no
  listed product (no thin pages). A `brand` query parameter is ignored: the URL fixes the brand.
- No facets besides price: `search_facets` has no brand argument, so its counts would describe the whole catalog.
  A brand-aware facets RPC can come later if brand pages get traffic.
- SEO: canonical `/brand/<slug>` per locale, filtered/sorted variants noindex (same rule as categories); brands with
  listed products are in the pages sitemap. `brand_product_counts` (0057): public catalog data, security invoker.
- Product page: "Brand: <name>" links to the brand page when the product itself is listed (offer_count > 0).
- Review fix: a path with a malformed percent-escape made Next.js answer 500 on every route; the proxy now answers
  400 (as the public reverse proxy already did), and the brand/category resolvers return 404 instead of throwing.

## Favorites alert link; backlog decisions (2026-12-08, agent; review welcome)
- Each favorite links to `/p/<slug>?alerta=1`, which opens the product's alert form (create, or edit when the user
  already has an alert for it). No new data; the canonical product URL is unchanged.
- "Popular this week" on the home page is NOT built: clicks cannot be deduplicated without IP (rule 8), so a shop
  could push its own products; needs a founder decision, together with the `register_click` item.
- "Did you mean" on zero results is dropped: 0039's typo tolerance already matches near words.

## Merchant lowest-price share (2026-12-08, agent; review welcome)
- Merchant page section "Prices compared": among the shop's listed products that at least one other active shop also
  sells, on how many it has the lowest total price. Same key as the offer ranking (price + shipping, or price alone
  when shipping is unknown); a tie counts for each tied shop. RON offers, active offers/shops/products only.
- Hidden when nothing is compared. Computed identically for every shop (P2B: a fact, not a ranking or a badge) and
  explained in a note on the page; the offer order is unchanged. `merchant_price_stats` (0058), security invoker.
- Review: 0059 starts from the shop's own offers (index) instead of scanning every active offer; the note now says
  out-of-stock offers count too, as in the offer list (the ranking key is unchanged).
- Compare page share button (0.37.0): shares `/comparare?p=<cleaned slugs>` (unknown and duplicate slugs dropped,
  "differences only" not carried); the page stays noindex.

## Rating distribution and drops by category (2026-12-08, agent; review welcome)
- Merchant page: approved reviews only (pending/rejected/removed never count), 5..1 stars with count and whole-number
  share; hidden without approved reviews. Five head-count queries (RLS: anon reads approved reviews only).
- Home page: up to 6 top-level categories with the most current price drops, each linking to
  `/reduceri?categorie=<path>`. `price_drop_categories` (0061) takes `price_drops(<path>)`'s total per top-level
  category, so the Omnibus rules stay in one function (0060 read through price_drops' 60-row cap and was replaced).
  Review: the home page is dynamic (session) and the RPC runs price_drops per top-level category, so the result is
  cached across requests for 60 s (unstable_cache; Cache Components are not enabled). Up to a minute of staleness.

## Alert sparklines and compare-with links (2026-12-08, agent; review welcome)
- `/cont/alerte`: per alert, a sparkline of the lowest offer price per day over 30 days with its low/high as text.
  `alert_price_series` (0062) computes every alerted product in one call (security invoker, `auth.uid()`, not for
  anon), same rule as the product chart: active offers, last recorded price per day, offer price (not total).
  Hidden with fewer than 2 days of data. If the RPC fails the page still renders without sparklines.
  Review note: unlike the product chart, offers that are no longer active are left out on every day (RLS hides them
  from users anyway), so on days when a since-removed offer was cheapest the sparkline can sit slightly higher.
- Product page, under "Similar products": "Compare this product with: A · B · C" (up to 3) links to
  `/comparare?p=<this>,<similar>`. No new data.

## Scale check of the newer RPCs (2026-12-08, agent; review welcome)
- Synthetic set inside a rolled-back transaction on DEV: +20 shops, +10k products, +50k offers, +67k history rows,
  a third of the offers dropped 3 days ago (far more drops than a real catalog), 100 alerts for one user.
- Fine: merchant_price_stats 48 ms, brand_product_counts 4-8 ms, search_products with a brand 11 ms,
  alert_price_series (100 alerts) 72 ms. No index needed.
- price_drops 1.2 s and price_drop_categories 5.1 s: the cost is per candidate offer (three history functions), not
  a missing index. 0063 moves the CTEs into price_drops_rows (one definition of the Omnibus drop set);
  price_drops keeps signature, result and order (zero differences old vs new on the synthetic set);
  price_drop_categories reads it once (5.1 s -> 1.2 s, and it is cached 60 s on the home page).
  Review: price_drops_rows stays callable by anon (invoker callers need it); it costs the same as one price_drops
  call, which also computes the whole set, so no new load surface.
- Later, if a real catalog reaches tens of thousands of offers: materialize price_drops_rows every 15 min (pg_cron
  after imports) and serve the drops pages from that table.

## RPC load and search-miss privacy (2026-12-08, agent; review welcome)
Follow-ups of the 0.39.1 release review (migration 0064).
- Anon already has `statement_timeout = 3s` (role setting, applied by PostgREST), so no heavy anon call runs longer.
  A Kong rate limit was not used: behind the DSM reverse proxy Kong sees one client IP for all public traffic, and
  the vendored Kong config would drift from upstream. No service-role key in the web app either.
- Price drops: `price_drop_set` holds the Omnibus drop set, rebuilt every 15 min by pg_cron (`refresh_price_drop_set`,
  advisory lock, delete + insert in one transaction so readers keep the old set). `price_drops` and
  `price_drop_categories` read it through `price_drop_set_rows` (definer, every catalog visibility rule written out)
  and re-check each row live: offer still active, in stock, same price, still the cheapest total of the product,
  shop and product active, drop period younger than 30 days. So a listed drop is never staler than the offer; a new
  drop can take up to 15 minutes to appear. `price_drops_rows` is no longer executable by anon / authenticated.
- `record_search_miss`: a global budget of 60 calls a minute (`rpc_throttle`, per-minute counters kept 1 hour) is
  taken before the re-check search; calls over the budget return false and record nothing.
- Search misses: `/admin/synonyms` lists only texts searched at least twice in the period; a text seen on one day
  only with one hit is deleted after 7 days (90-day retention otherwise). One-off texts are the ones most likely to be
  personal (a name, an address).
- `alert_current_price` / `alert_last_known_price` are security invoker with explicit active shop / product filters,
  so a hidden shop's price can no longer become an alert's reference.
- Review of 0064 (code-reviewer + sonnet), fixed in 0065: the throttle row lock was held through the re-check
  search (callers queued, then hit the 3 s timeout); now the budget is read first without a lock, calls over it write
  nothing, and accepted calls count in one of 32 random slots (a few calls of overshoot accepted). No foreign keys on
  price_drop_set (a concurrent offer delete aborted the refresh). A drop whose offer had any other price since the
  drop started is hidden live (A -> B -> A within 15 min). Index on search_misses(query) for the purge.
  Rejected: "the frozen lowest_30d can overstate the percentage": the 30-day window only loses old points as it
  slides, so the real lowest can only rise and the shown percentage is at most understated. Calls that time out roll
  back their count (accepted: the same searches are anon-callable directly and capped by the 3 s timeout). No
  monitoring of the refresh job yet: an empty set only empties the drops pages.
  Found by E2E: PostgREST preloads pg-safeupdate, so the refresh's unqualified DELETE failed over REST (0066: `where true`).

## Localized 400 page and data-quality links (2026-12-08, agent; review welcome)
- URLs whose path cannot be decoded (`%FF`, `%C0%AF`) get a small HTML page from the proxy in the language of the
  path prefix (Romanian otherwise), `noindex`, no scripts, same static CSP as the maintenance page. Escapes that the
  DSM reverse proxy already rejects (`%E0%A4%A`) never reach the app and keep nginx's own 400 page.
- Admin product page: category (path from our tree) and brand. An empty field leaves the value unchanged, so the
  form cannot clear anything by accident. The brand is found by name_norm, then aliases, and created when unknown
  (same rules as the worker). The worker never overwrites a product's category or brand once set. Every change is in
  moderation_log. `/admin/quality` links products without a category or brand to `#categorie` / `#brand`; image and
  GTIN/MPN gaps come from the feeds and link to the product page as before.
- Review (code-reviewer + sonnet), fixed in 0068: the category path is matched lowercased and without surrounding
  slashes; brands without a letter or digit and the worker's placeholder names ("n/a", "generic", "fara brand", ...)
  are refused. The form is keyed by the saved values so it shows them again after a save; inputs point to the hint
  with aria-describedby. Rejected: "the proxy now bundles the message files" (the maintenance page already imports
  the same files); "NBSP around the category path" (JS trim removes it before the RPC). Known: the category datalist
  is capped at PostgREST's 1000 rows (the tree is far smaller; the RPC accepts any path).

## Scheduled jobs status (2026-12-08, agent; review welcome)
- Follow-up of "RPC load and search-miss privacy" (a stopped drop set refresh went unnoticed): instead of a separate
  email for one job, the admin dashboard lists every pretzuri_* pg_cron job (admin_cron_status, definer, admin_guard)
  with its schedule, newest run and failures of the last 24 hours. "Failed": the newest run or any run of the last
  day failed (the error text is shown, admins only). "Late": no run started within twice the expected gap + 5 min
  (gaps in SQL, cron_expected_gap_min, since 0071; daily "M H * * *" schedules = 24 h; unknown schedules are not
  checked).
- pg_cron keeps every run forever; rows of pretzuri_* jobs older than 30 days are deleted daily
  (pretzuri_purge_cron_history).
- Email when a job turns red: done in 0.43.0 (see "Scheduled job emails").
- Review (code-reviewer + sonnet), fixed in 0070: "failed" only when the newest run failed; a fine newest run after
  a failure in the last 24 h is "recent errors" (warn), shown with the time and text of that failure (the RPC now
  returns the newest failure); an RPC error shows a notice instead of hiding the section; the purge also removes
  history of jobs that no longer exist; a unit test checks every pretzuri_* cron.schedule in the migrations has an
  expected gap. Rejected: "pg_cron RLS may hide the jobs from the definer" (the owner scheduled them: E2E sees
  every job); an index on cron.job_run_details (not our table; at most ~30 days of rows after the purge).


## Control characters in URL parameters (2026-12-08, agent; review welcome)
- Found while testing edge inputs: a NUL byte (`?q=a%00b`, `spec_*` filters) reached Postgres ("invalid byte
  sequence") and the search / category pages answered 500, the suggestions API 503. `stripControlChars` (C0 controls
  and DEL become spaces) now runs in parseListingParams (query, spec names and values), parseSuggestQuery and the
  admin users / categories search boxes. Other URL inputs are already checked by a regex or an allowlist (drops
  category, compare slugs, brand / product / merchant slugs, /go source, unsubscribe token).
- Open: form fields (contact, admin forms) are not checked for NUL; a crafted POST would get the generic error
  message, not a crash. A shared zod refinement could cover them later.

## Empty search results (2026-12-09, agent; review welcome)
- A search that finds nothing without filters lists up to 8 top-level categories with products (most products
  first; same category_tree as the menu, no new query). With filters, the empty box repeats "search without filters"
  (the filter panel is folded on phones). No "did you mean" (dropped earlier: typo tolerance already matches near
  words). Small UI change: no cross-model review.

## Scheduled job emails (2026-12-09, agent; review welcome)
- Completes "Scheduled jobs status": check_job_health() (pg_cron `pretzuri_job_health`, every 15 min) records a row
  only when a job turns red (newest run failed, or late: no run within twice the expected gap + 5 min) or recovers
  (or is unscheduled / paused while red); alerts-dispatch sends one Romanian summary email per run to
  CONTACT_NOTIFY_EMAIL, retried for 7 days, exactly like the feed health emails (0048). Jobs already red when the
  migration runs are recorded as notified (no burst).
- The expected gaps moved to SQL (cron_expected_gap_min) and admin_cron_status returns them, so the dashboard and the
  emails use one definition; a unit test checks every scheduled job is covered (by name or as a daily schedule).
- Verified on DEV with a fake failed run: "are probleme" email, then "și-a revenit" after removing it (Mailpit).
- Limit: if pg_cron stops entirely, no check runs and no email is sent (the dashboard then shows every job late).
- Review (code-reviewer + sonnet), fixed in 0072: a red job recovers only after its two newest runs succeeded (no
  email at every check for a job failing every other run); a red job with no run yet (recreated) stays red; nothing
  is "late" until twice its gap has passed since the database started (DEV is started every working day: without
  this every frequent job looked late and a burst of emails went out). One email lists only the newest state of each
  job. Known limits: the check samples the newest run every 15 min, so a failure followed by a success before the
  next check is not emailed (the dashboard's "recent errors" shows it); if check_job_health itself raises, nothing is
  emailed (its own job shows "failed" on the dashboard); a "recovered" can be emailed for an outage older than the
  7-day retry window whose "red" email never went out.

## About page (2026-12-09, agent; review welcome)
- `/despre-noi` ("About us") was added because affiliate networks look for it when approving a site. It is a
  TextPage (`AboutPage` messages): what Pretzuri does, where offers come from (feeds only, no scraping), fixed
  ranking, affiliate funding without influence, what we do not do, and who runs it.
- No personal data: "an independent project from Romania, run by a private individual", plus the same operator block
  as the legal pages (contact form only), per the founder's 2026-12-01 decision.
- Linked from the footer and listed in the sitemap. Goes to PROD only after the founder reviews the text.
- Contact topic "Partnership" (0.45.0, migration 0073): shops and affiliate networks that want their offers listed
  pick it instead of "other"; the About page points to it. Same rate limits, retention and notification as every
  other contact request.

## Demo catalog notice (2026-12-09, founder chose option A)
- While PROD shows only the sample-feed catalog, every page carries a "Catalog demonstrativ" notice under the header
  (test data, not real offers; link to the About page). Affiliate networks review the site before approval and must
  not mistake sample data for real offers; visitors must not either.
- Build arg `NEXT_PUBLIC_DEMO_CATALOG`, default on ("anything but false"), so a demo catalog is never shown unmarked.
  Turn it off in `infra/nas/env/web-<env>.env` and redeploy the web app once real feeds are imported.
- PROD stays `NEXT_PUBLIC_NOINDEX=true` while the catalog is demo data (no test products in search engines).

## Profitshare API (2026-12-11, agent; review welcome)
- Source: the official affiliate API (apidoc https://doc.profitshare.com/affiliates/docs/, read from the public docs
  bundle). The official PHP client is GPL-2.0, so not used (rule 13); the MIT go-profitshare client was only read for
  field names (nothing copied). Signing, limits and field map: `docs/FEED-FORMAT.md` "Profitshare affiliate API".
- No migration: a feed source of type `profitshare` with the URL
  `https://api.profitshare.ro/affiliate-products/?filters[advertiser]=<id>` switches the worker to API mode. The rest
  of the pipeline (normalize, matching, upsert, expiry, price history / Omnibus) is unchanged.
- The API documents no product id, EAN, currency or availability: the external id is a hash of the shop link (tracking
  parameters dropped); currency RON; availability unknown unless the live API sends it. Matching therefore relies on
  brand + part_number and title similarity more than on GTIN. `price_discounted` is not used until live data shows
  whether it includes VAT (what counts as a reduction stays the founder's rule).
- Tracking links: `link` is used as the affiliate URL when it is already a profitshare.ro link; otherwise links are
  created with POST affiliate-links once per shop URL and reused from the offers of the source. If creation fails the
  offers import without an affiliate URL (no "Link afiliat" label, plain nofollow), and the run message says why.
- Paging safety: a missing total_pages on a full page, an empty page inside the range or products past total_pages
  fail the run (no expiry), so a short API answer never expires offers.
- Merchants and feed sources are created by staff (admin or SQL), not by the worker: feed_worker keeps its narrow
  grants, and listing a shop stays an editorial choice (its own terms on channels, art. 4.9).
- Reviews (code-reviewer + sonnet), fixed: paging checks; links matched by the name sent with each URL; abortable
  waits on shutdown; tracking parameters dropped from the id. Rejected: "30k products take ~3 h" (1 500 pages x
  1.1 s is ~27 min; the job limit is 3 h, about 200k products). Known limit: the reused-link map holds every
  (url, affiliate_url) of the source in memory (~30 MB at 100k offers).
- Live data (2026-12-11, after the credentials were stored): the signed string differs from the PHP samples for
  requests without a query (see FEED-FORMAT); products carry a ready `affiliate_link` (used unchanged, so no links are
  created); `part_number` is the shop's own code, so it is no MPN by default (opt in per source); rows sharing one
  shop link are imported once. First import on DEV: 12 medium shops of different categories (about 10k products);
  the big catalogs (FashionDays ~100k, Vegis ~21k, CITGrup ~15k, Vonmag ~14k, ...) wait for a decision on NAS disk
  and image cache size. Each advertiser's own terms on channels (art. 4.9) must be checked before PROD
  (LEGAL-QUESTIONS #21).
- The API key was visible in a screenshot shared in a session on 2026-12-11; Profitshare offers no way to generate a
  new one, so the founder keeps it. It is stored only in `profitshare.secret.env` on the NAS.

## One offer per shop and product (2026-12-11, founder's decision)
- Found on the first real import: some shops list dozens of variants under one name (Exclusive-home: 106 x "Lenjerie
  finet, cu elastic", 75-110 lei, colour/size not in the name). They all match one product, which then showed 106
  offers of the same shop. The founder chose (option 1 of 3): keep only the cheapest variant of each shop per product
  (its own link), ties keep the first; the rest are counted in the run message. Ranking is unchanged (still one row per
  offer, ordered as in "Ranking"); the product page simply has at most one offer per shop and feed.
- Done in `writeBatch` for every feed type: a dearer variant is not written (an offer stored for it earlier is unseen
  and expires with the run); a cheaper variant later in the run replaces the kept one (deactivated after the run).
- Review (code-reviewer), fixed: the stored offers of dropped variants are deactivated right after the run (they no
  longer wait for expiry, which a partial or not-modified run skips); an available variant beats a cheaper
  out-of-stock one ("cheapest variant" read as the cheapest one a visitor can buy). Verified on DEV: Exclusive-home
  1 155 rows -> 199 offers for 199 products, a second run 0 new / 199 unchanged / 0 expired.
- Rejected alternatives: show all variants grouped per shop in the UI (more UI + RPC work, more data); leave as is.
- Limits: the cheapest variant can change between runs (the offer row then changes, its price history restarts);
  variants of different products that share a name exactly stay merged (name-only shops; GTIN would fix it).

## First Profitshare category mapping (2026-12-11, agent; review welcome)
- 105 of the 129 shop category paths of the 12 DEV shops were mapped by the agent with the same SQL as
  admin_map_categories (6 701 products got a category). Generic paths ("Diverse", "Cadouri", "Gadgeturi",
  "Accesorii", Giftspot "Mobila si Accesorii", "Pentru acasa", "Smart Home") stay unmapped for a manual choice in
  /admin/categories: their products are still searchable. Debatable choices: "Paturi" (blankets) -> textile,
  "Boilere" -> instalatii-sanitare, Kärcher's single path -> casa-gradina, "Purificatoare/Dezumidificatoare" ->
  electrocasnice (no subcategory yet), Sole "Cosmetice" -> sanatate-frumusete.

## 2Performant API and one network per shop (2026-12-11, agent; founder's go for PROD)
- 2Performant programs are read from the affiliate API (see FEED-FORMAT), with quicklinks as affiliate URLs, so the
  founder only applies to programs in the 2Performant UI; the agent creates the shops and sources.
- A shop in both networks is imported from one network only (two sources would make two offers for one shop):
  Dwyn from 2Performant (about 75 000 products against about 9 000 on Profitshare); Vonmag, Case-smart and CITGrup
  stay on Profitshare (already imported there). Revisit when commissions or coverage differ.
- evoMAG uses its "Produse in stoc magazin" feed (8 000 products) instead of the full 93 000 one; Ozone (160 000
  products, about 2.2 h at one call per second) waits until the job expiry or a larger page size allows it.
- Profitshare advertisers whose API answers an empty catalog (Techstar, Perfect Bijoux) get no PROD source.

## Indexing on PROD (2026-12-11, founder's decision)
- `NEXT_PUBLIC_NOINDEX=false` on PROD once real affiliate offers were live, although COMPLIANCE §4 items 1–5
  (operator form, lawyer answers, contact mailbox, Brevo DPA, legal page review) and LEGAL-QUESTIONS #20/#21 are
  still open: the founder accepted the risk explicitly. Those items stay open and must be closed before the first
  affiliate payout.
- 2Performant programs: the agent applied in the founder's name (Claude in Chrome, founder's request) to Romanian
  shops with a product feed that do not refuse comparators; Adult programs and adult-looking pages skipped; the
  founder left intimax.ro (Adult). Joining accepts each merchant's own terms.

## Bulk category mapping on PROD (2026-12-13, agent; review welcome)
- The 1000 unmapped shop category paths with the most offers (83% of the unmapped offers) were reviewed by the
  agent, with sample offer titles for unclear paths; 841 were mapped with the same effect as admin_map_categories
  (most specific fitting category, never a guess). Generic, promo, seasonal, brand-only, mixed and adult paths stay
  unmapped for /admin/categories. Products were updated in 20k-row batches so the worker is not blocked.
- Debatable choices: a path name that contradicts its products follows the products (fashiondays "Bigudiuri
  Electrice" -> ceasuri-bijuterii); printer consumables -> periferice; school bags and pencil cases -> papetarie;
  watch straps and tablet accessories -> telefoane-tablete; nail polish -> sanatate-frumusete (not machiaj).
- Missing tree branches (need the founder's choice): surveillance/security (CCTV, alarms, intercoms, ~3 000
  offers), optics/eyeglasses (lensa, ~3 900), party/trophies, professional medical/dental/vet and salon supplies,
  cleaning products, wine-making. Age-restricted goods (vapes, self-defense items and blades) stay unmapped until the
  founder decides whether to list them at all.
