# Pretzuri — Roadmap (tick boxes as tasks finish)
Market: Romania · Model: free for users; affiliate/CPC later (disabled now) · DEV first, PROD on request

## Phase 0 — Setup
- [x] Project rules: `AGENTS.md`, `CLAUDE.md`, `.claude/agents`, `.claude/skills`, docs
- [x] Git repo `catalin-it/pretzuri` (private), deploy key via SSH alias `github-pretzuri`
- [x] App skeleton: Next.js 16 + TS strict + Tailwind + next-intl (`ro` default, `en`) + Serwist + Vitest + Playwright
- [x] `infra/supabase` vendored (self-hosted v0.8.4) + `PRETZURI.md` with local changes, pg_cron + pg_trgm
- [x] `infra/nas` scripts: deploy-supabase, deploy-web, deploy-worker, db-migrate, gen-types, psql, dev-up, dev-down, backup-prod
- [x] Supabase DEV on the NAS (`pretzuri-dev`, 127.0.0.1:8400) + Mailpit (8425)
- [x] Web DEV container (`pretzuri-dev-web`, 127.0.0.1:3400)
- [ ] Cloudflare DNS + "Always Use HTTPS", DSM Reverse Proxy rules, origin certificate (user, steps in `infra/nas/README.md`)
- [ ] Verified: `https://dev-pretzuri.it-ist.ro/ro` and `https://api-dev-pretzuri.it-ist.ro/auth/v1/health`

## Phase 1 — Database
- [x] Extensions (pg_trgm, pg_cron, unaccent) + FTS config `simple_unaccent`
- [x] Catalog: categories (seeded tree), brands (+aliases), products, product_images
- [x] Merchants, feed_sources, category_mappings, settings
- [x] Offers, price_history, 30-day lowest price functions (Omnibus)
- [x] Import tables: import_requests, feed_runs, feed_run_errors, match_queue
- [x] Users: profiles, user_roles/is_admin, favorites, price_alerts, push_subscriptions, view_history
- [x] Reviews (pre-moderation, reports, moderation log)
- [x] Clicks (+ daily aggregates), monetization tables (cpc_rates, promotions, affiliate_commissions) disabled
- [x] Role `feed_worker` with minimal grants; RLS audit green; SQL tests
- [x] pg_cron: expire offers, enqueue due feeds, retention (view_history, clicks), aggregates

## Phase 2 — Feed import
- [x] Worker package (`worker/`), Dockerfile, compose with limits, `deploy-worker.sh`
- [x] pg-boss queue + `import_requests` poller
- [x] Download (SSRF guard, size limit, gzip, ETag) + streaming XML/CSV parsers
- [x] Adapters: 2Performant, Profitshare, direct (`docs/FEED-FORMAT.md`)
- [x] Validation + normalization (price, currency, GTIN, MPN, brand, stock, shipping, categories)
- [x] Matching: GTIN → brand+MPN → title similarity; match_queue
- [x] Upsert offers + price history + expiry + run report
- [x] Image cache: download, thumbnail (sharp), Storage bucket `product-images` (migration 0031, `worker/src/images/`; offers keep the shop URL, `products.image_path` points to the cached WebP)
- [x] Sample feeds imported on DEV; second run proves expiry + price history
- [x] Profitshare affiliate API client + API feed source (signed requests, throttling, tracking links created once and reused, paging checks; `worker/src/profitshare/`) (0.47.0)
- [x] Profitshare on DEV with real data: live format checked, 12 shops imported (~10k offers, all with affiliate links), 105 of 129 shop categories mapped (0.47.0)
- [x] One offer per shop and product: cheapest variant kept (founder's decision, 0.47.0)
- [ ] Profitshare: remaining 21 shops with a catalog (FashionDays ~100k, Vegis, CITGrup, Vonmag, ...) after a decision on NAS disk / image cache; manual mapping of the 24 generic shop categories
- [x] 2Performant affiliate API source (sign-in session, quicklinks, paging checks, feed/program check; `worker/src/twoperformant/`) (0.47.0)
- [ ] Real shops on PROD (Profitshare + 2Performant), demo catalog removed (0.47.0 release)

## Phase 3 — Public pages
- [x] Layout, header search, home (categories, price drops)
- [x] Search (FTS + trigram), category listing with filters (price, brand, merchant, specs) and sorting
- [x] Product page: offers by total price, stock, merchant, price history chart, 30-day lowest, specs, JSON-LD
- [x] Price history periods (7D/30D/3M/6M/1Y/All) with lowest / average / highest (0.6.0)
- [x] `/go/<offerId>` redirect + click counting (no personal data), sponsored/affiliate marking
- [x] Compare 2–4 products
- [x] Merchant profile page + approved reviews
- [x] "Cum ordonăm" (P2B), legal pages (privacy, terms, cookies, affiliate disclosure) — privacy/terms are drafts
  pending legal review (operator identity placeholder, LEGAL-QUESTIONS 1); cookies are a section of the privacy page
- [x] SEO: sitemap, robots, canonical, hreflang — `/sitemap.xml` is an index of `/sitemap/pages.xml` and
  `/sitemap/products-<n>.xml` (20k products each, read in 1000-row batches) (0.16.1)
- [x] PWA: manifest, service worker, offline page, install prompt (footer button; iOS hint)

## Phase 4 — Accounts & alerts
- [x] Auth: email code + optional password (Mailpit on DEV)
- [x] Sign-up with password, password sign-in by default, password reset (0.7.0)
- [x] Favorites, view history (90 days), account deletion + data export (GDPR)
- [x] Price alerts: target price, push (VAPID) + email, unsubscribe
- [x] Merchant reviews: submit, report (DSA)

## Phase 5 — Admin
- [x] Feed sources (CRUD, run now, run reports)
- [x] Category mapping
- [x] Matching queue (merge / reject / split)
- [x] Review moderation (statement of reasons)
- [x] Users and roles
- [x] Staff: admin + moderator roles, `/admin/staff` with reasons and log (0037)
- [x] Maintenance mode with message and automatic end (`/admin/maintenance`, 0037)

## Phase 6 — Legal & compliance (see docs/legal/COMPLIANCE.md)
- [x] Legal texts for a private-individual operator (privacy, terms, cookies, legal info + DSA contact point)
- [x] Operator identity from NAS-only env, security.txt, 16+ notice, footer links (ANPC)
- [x] GDPR register, breach / DSR / DSA procedures
- [x] Auth audit log purged after 90 days (0033), web container log rotation
- [x] Contact form `/contact` (no public operator data, reason mandatory) + `/admin/contact` (0034, 0035)
- [x] Email the operator when a contact request arrives (0036, alerts-dispatch, `CONTACT_NOTIFY_EMAIL` in NAS env; no requester data in the email)
- [x] DSA art. 16(4)-(5): email the reporter on receipt and on decision for in-app review reports (0.10.0)
- [ ] Founder: operator form + affiliate income (LEGAL-QUESTIONS #13), operator data on PROD, Brevo DPA, lawyer review

## Phase 7 — Quality (continuous)
- [x] 0.46.0 review follow-ups: purge_cron_history keeps unnamed jobs' history (migration 0074); the operator's job email no longer carries the raw pg_cron error text (0.47.0)
- [x] Client i18n payload: only the namespaces client components use (`src/i18n/client-messages.ts`, unit test
  guards it) — ~40% smaller HTML per page (0.7.1)
- [x] One-click unsubscribe from alert emails without sign-in: per-alert token, RFC 8058 `List-Unsubscribe-Post`,
  confirmation page `/alerte/dezabonare` (migration 0038, 0.8.0)
- [x] Search: word prefixes + typo fallback (pg_trgm word_similarity) when nothing matches exactly; operators keep
  their meaning (migration 0039, 0.9.0)
- [x] Mobile header: two rows from 360 px, one row from 768 px (0.9.1)
- [x] Skip-to-content link (WCAG 2.4.1), focus visible on every control (checked by keyboard walk) (0.9.2)
- [x] DSA emails: receipt + decision to the reporter (art. 16), statement of reasons to the review author (art. 17)
  (migrations 0040-0041, 0.10.0)
- [x] Price drops page `/reduceri` (category filter, sort by date / percentage / price) and home page drops based on
  the Omnibus 30-day lowest price instead of the shop's old price; "N days tracked" counts the days before the price
  change (migration 0042, 0.11.0)
- [x] Search suggestions while typing (`/api/search/suggest`, same matching as the search page; WAI-ARIA combobox,
  works without JavaScript as a plain form) (0.12.0)
- [x] Compare: differing specs highlighted (case/spacing ignored, missing = different), "differences only" link
  (`?doar=diferente`, no JavaScript needed), lowest best price / 30-day price marked (0.13.0)
- [x] Merchant pages with delivery info computed from the shop's active offers (free share, paid range, most stated
  delivery time; migration 0043); delivery times shown with their unit ("1-2 zile lucrătoare") (0.14.0)
- [x] JSON-LD check: Product (+ description), AggregateOffer, BreadcrumbList valid with absolute URLs; WebSite on the
  home page (no SearchAction: Google retired the sitelinks search box); e2e parses them (0.14.1)
- [x] Test pass account/alerts/favorites (keyboard, expired session, English at 375 px; e2e 13): alert target accepts
  prices with thousands separators as displayed ("1.234,50 lei"); ambiguous "12,345" still rejected (0.14.2)
- [x] Test pass reviews: HTML in reviews stays escaped; star ratings get role="img" + label (aria-label on a generic
  span is not announced), favorite button star hidden from screen readers; long words wrap at 375 px (0.14.3)
- [x] Test pass admin at 375 px (e2e 09 checks every admin page, ro + en): table scroll boxes are `relative` so
  screen-reader-only labels inside cells no longer widen the page (/admin/staff overflowed by 139 px) (0.14.4)
- [x] PWA + legal pages pass (manifest, icons, /serwist/sw.js headers, offline pages precached, security.txt,
  robots on DEV): no issues found
- [x] Category landing text from catalog facts (products, shops, price range) on the unfiltered first page; meta
  description with the product count. Written SEO copy per category: later, if the founder wants it (0.15.0)
- [x] Alert email digest: opt-in "once a day" (profile), emails held until 08:00 Europe/Bucharest and sent as one
  message per user; push immediate (migration 0044, alerts-dispatch) (0.16.0)
- [x] 1000-row API cap audit: GDPR export (favorites, view history, reports) and price history read in pages
  (`fetchAllRows`); admin lists are paginated or small, the worker uses SQL directly (0.16.2)
- [x] Performance pass: product image high priority (LCP), first 4 listing cards eager, preconnect to the Storage
  host; measured budget in DECISIONS "Performance budget" (0.16.3)
- [x] Admin import dashboard: "Feed health" on /admin (last 10 runs per source: signals failed/late/never/drop/
  invalid/unmapped, success rate, rows trend sparkline; problems first) and on /admin/feeds/[id] (0.17.0)
- [x] Search synonyms: admin-editable groups (`/admin/synonyms`, migration 0045) expand query words in the prefix
  path of search; starter groups for phones, TVs, laptops, headphones, printers, speakers, watches (0.18.0)
- [x] JSON-LD check: Product only with active offers, AggregateOffer from item prices (no shipping), gtin format
  check; BreadcrumbList + visible breadcrumb on merchant pages (0.18.1)
- [x] Accessibility pass without axe: token contrast unit test (WCAG AA text 4.5:1, UI 3:1; `--border` darkened),
  keyboard walk E2E (spec 14: visible focus on every stop, no trap, no positive tabindex, compare/account by keyboard),
  header Categories menu closes on Escape / outside click / navigation (0.18.2)
- [x] Listing filters "in stock only" / "free shipping" with facet counts; same-offer rule with the shop filter
  (migration 0046) (0.19.0)
- [x] Merchant page lists the shop's products (its own offer price + shipping, cheapest first, 24 per page) (0.20.0)
- [x] Similar products on the product page (same category, pg_trgm title similarity >= 0.2, up to 6; migration 0047) (0.21.0)
- [x] Share button on product pages (Web Share API, copy-link fallback, no third-party scripts) (0.22.0)
- [x] Operator email when a feed's health turns red (failed / late or stuck) and when it recovers (migration 0048, pg_cron every 15 min, alerts-dispatch to `CONTACT_NOTIFY_EMAIL`) (0.23.0)
- [x] Zero-result searches for admins: daily counts of normalized texts, PII-looking texts dropped, 90-day retention, list on /admin/synonyms (migration 0049) (0.24.0)
- [x] Phrase synonyms (2-4 word terms, longest match in the query, results only grow; migration 0050) (0.25.0)
- [x] Price alert variants: "any drop" (1 leu and 1 % below the reference, moving reference) and "back in stock" (one-shot); Omnibus-neutral texts (migration 0051) (0.26.0)
- [x] Atom feed of the price drops page (`/[locale]/reduceri/atom.xml`, newest 50, same Omnibus wording, linked from the page) (0.27.0)
- [x] Recently viewed products on the home page for signed-in users (last 8 from view_history) (0.28.0)
- [x] Admin: clicks per shop per day (7/30/90 days; click_daily + today's raw clicks; migration 0052); rollup_clicks re-aggregates the last 7 days (0053) (0.29.0)
- [x] Account alerts page: filter (all / active / paused / notified) and sort (newest / closest to target / product), server-rendered links (0.30.0)
- [x] Favorites: price change since added (`favorites.price_at_add`, set by a trigger; migration 0054) (0.31.0)
- [x] Favorites: sort (recently added / biggest drop since added / price / product) (0.32.0)
- [x] Product page: offers last updated time (latest `offers.last_seen_at`, Romania time) (0.33.0)
- [x] Category page: link to the category's price drops when there are any; drops page keeps a deeper category selected (0.33.0)
- [x] Brand pages `/brand/<slug>` (listed products, price filter, sort, pagination; 404 without listed products; in the sitemap; linked from the product page; migration 0057) (0.34.0)
- [x] Favorites: one-click price alert (`/p/<slug>?alerta=1` opens the alert form; "edit" when an alert exists) (0.35.0)
- [x] Merchant page: lowest total price share among products also sold by other shops (migration 0058) (0.36.0)
- [x] Merchant price stats without a full scan (migration 0059, review of 0058) (0.37.0)
- [x] Merchant page: rating distribution of approved reviews (5..1 stars, counts, shares) (0.38.0)
- [x] Account alerts page: 30-day lowest-price sparkline per alert (one RPC, migration 0062) (0.39.0)
- [x] Operator email when a scheduled job fails or is late, and when it recovers (job_health_alerts, pg_cron every 15 min, alerts-dispatch; expected gaps in SQL shared with the dashboard; migrations 0071-0072) (0.43.0)
- [x] "Despre noi" page for affiliate network approval: what the site does, data sources, funding, operator as a private individual with the contact form only; footer + sitemap (0.44.0)
- [x] Contact form "Partnership" topic for shops and affiliate networks (`/contact?subiect=partnership`; migration 0073); first E2E test of the contact form (0.45.0)
- [x] "Catalog demonstrativ" notice on every page while the catalog is sample data (`NEXT_PUBLIC_DEMO_CATALOG`, founder choice A for affiliate approval) (0.46.0)
- [x] Empty search results: up to 8 top-level categories (most products first) or, with filters, "search without filters" (0.42.0)
- [x] Fix: control characters (NUL) in search / spec filter / suggestion parameters caused a 500 / 503; now spaces (0.41.1)
- [x] Admin dashboard: scheduled jobs (pg_cron) with newest run, failed / late flags; pg_cron history purged after 30 days (migrations 0069-0070) (0.41.0)
- [x] Localized 400 page for undecodable URLs (proxy, ro/en, link home) (0.40.0)
- [x] Admin product page: set category and brand (brand found or created like the worker; empty = unchanged; migrations 0067-0068); data-quality report links to the field (0.40.0)
- [x] Release review follow-ups: price drop set materialized every 15 min with live re-checks, record_search_miss budget of 60/min, admin search misses only texts searched twice (one-offs deleted after 7 days), alert price functions without definer (migrations 0064-0066) (0.39.2)
- [x] Scale check of the newer RPCs on a synthetic 50k-offer set (rolled back); price_drops split into price_drops_rows so drop categories compute once (migration 0063, ~5 s -> ~1.2 s) (0.39.1)
- [x] Keyboard / a11y walk of the newer sections (brand, merchant stats, compare share, alert filters + sparklines, favorites sort) in spec 14: no issue found (0.39.0, test only)
- [x] Performance budget enforced by E2E spec 15 (home, product, category, brand, merchant, drops, search) (0.39.0, test only)
- [x] Product page: "compare this product with" links to the closest similar products (0.39.0)
- [x] Home page: top-level categories with the most current price drops (migrations 0060-0061) (0.38.0)
- [x] Compare page: share button (link with the cleaned product list) (0.37.0)
- [x] Admin data-quality report `/admin/quality`: products without image, category, brand or GTIN/MPN; offers without shipping per shop (migrations 0055-0056) (0.32.0)
- [x] Product page: price history of the period shown as CSV (built in the browser from the chart series) (0.29.0)
- [x] Worker: image cache runs alongside feed imports (was ~10 min per shop between imports), at most one image job waiting; keep-alive socket timeout listener leak fixed (0.48.1)

## Later
- [ ] Merchant portal (feed submission, click statistics)
- [ ] Monetization: CPC per merchant/category, promoted positions ("Promovat"), affiliate commissions
- [ ] Meilisearch if Postgres search is not enough
- [ ] PROD on the NAS (stack running since 2026-11-25; pending: DSM rules + certificate, Brevo SMTP, operator data), then own domain + VPS

## Open decisions
- PROD SMTP provider (free tier).
- Answers in `docs/LEGAL-QUESTIONS.md`.
