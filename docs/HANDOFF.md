# Session handoff (prompt for a new Claude Code session)

Paste the block below as the first message of a new session in `c:\AI\pretzuri`, ideally as
`/loop <block>` so the session paces itself and keeps going.

---

Continue Pretzuri development without stopping, on DEV only. Do not ask me questions except the ones explicitly
allowed below. Reply to me in Romanian; code, comments, commits and docs in English.

## 0. Read first (lean: grep, then read with offset/limit)
- `AGENTS.md` and `CLAUDE.md` (rules 1-13 are non-negotiable), `docs/ROADMAP.md`, the last `##` sections of
  `docs/DECISIONS.md`, `docs/legal/COMPLIANCE.md` §4, `infra/nas/README.md`, and this file.
- Never read whole large files (`src/lib/database.types.ts`, `messages/*.json`, old migrations, `package-lock.json`).

## 1. State (2026-12-17)
- **Paused 2026-12-17 ~12:30 UTC by the founder:** agent monitoring stopped (no import checks running). PROD keeps
  running on its own (web, Supabase, worker, daily backup); **DEV STOPPED**. At the pause: 623 938 products,
  620 346 active offers, 83 import requests still queued (the worker keeps working through them), no 2Performant
  401 seen since 2026-12-13. NAS rebooted 2026-12-17 ~00:34 UTC (cause unknown, check the DSM log); PROD
  recovered by itself, orphan run 697 closed as failed. Waiting for the founder: deploy web PROD (commit 3580b2a,
  category_tree cache) and the search_products fix (§7 "Search too slow", ~95 anon timeouts per 3 h), then the
  other §7 open items (matching throughput, duplicate import jobs, price drops refresh, category tree gaps).
- **Resumed 2026-12-13 ~18:00 UTC after a short pause:** PROD runs (all containers healthy), **DEV stays STOPPED**
  (start it with `bash infra/nas/dev-up.sh` when needed). Imports continue from the queue (157 import requests
  queued at 21:00 UTC, about 8 runs/h; 2Performant sign-in OK, no 401). 500k products, 508k active offers,
  19k products without a cached image. The PROD DB was compacted (VACUUM FULL) during the pause: 1.9 GB, WAL back
  to ~1 GB. Orphan feed run 221 (worker killed at the pause) was closed as failed; the worker does not close such
  runs by itself (feed health shows them as "stuck" after 2 h).
- **Category mapping 2026-12-13:** the 1000 unmapped shop paths with the most offers were reviewed; 841 mapped
  (DECISIONS "Bulk category mapping on PROD"), products categorized in 20k batches. About 11 500 low-volume paths
  are still unmapped (/admin/categories); missing tree branches are listed there.
- **Backup (done 2026-12-13):** daily encrypted USB backup `pretzuri-prod-backup` (01:40) deployed with the
  one-tar-per-run script; first run `20261213T205550Z` OK (db dump 271 MB, 6 secret files, cryptcheck 0
  differences), restore test OK (decrypt + `tar -x` + `pg_restore --list`: 1493 entries). The partial image mirror
  and the old-layout test copies on the USB disk are purged (USB 4.1 TB free); old local `backups/` and
  `keys-backup/` deleted. The founder's copy of the encryption passwords:
  `backup-secrets/PAROLE-pentru-keepass.txt` (the founder deletes it after KeePass; never print it).
- Version **0.48.1** on DEV and PROD (0.48.1 image cache alongside feed imports + socket listener leak fix; 0.48.0 Open Graph/Twitter + home SearchAction/Organization + paged canonicals; 0.47.1 facet checkboxes + images inline; migration 0075 search strict_hit materialized; 0.47.0 Profitshare API source + migration 0074 + job email without raw error text; 0.11.0 price drops page `/reduceri` + migration 0042, 0.12.0 search suggestions,
  0.13.0 compare differences, 0.14.0 merchant delivery info + migration 0043, 0.14.1 JSON-LD additions, 0.14.2 alert price input, 0.14.3 rating a11y + wrapping, 0.14.4 table scroll boxes, 0.15.0 category summary, 0.16.0 opt-in daily alert email digest + migration 0044, 0.16.1 sitemap index + 1000-row PostgREST cap fixes, 0.16.2 complete GDPR export past 1000 rows, 0.16.3 image loading priority + preconnect, 0.17.0 admin feed health, 0.18.0 search synonyms + migration 0045, 0.18.1 JSON-LD fixes, 0.18.2 accessibility pass, 0.19.0 availability filters + migration 0046, 0.20.0 shop products on merchant pages, 0.21.0 similar products + migration 0047, 0.22.0 share button, 0.23.0 feed health email alerts + migration 0048, 0.24.0 zero-result search counts + migration 0049, 0.25.0 phrase synonyms + migration 0050, 0.26.0 price alert variants + migration 0051, 0.27.0 Atom feed of price drops, 0.28.0 recently viewed on the home page, 0.29.0 admin click stats + price history CSV + migrations 0052-0053, 0.30.0 alerts page filter/sort, 0.31.0 favorites price change since added + migration 0054, 0.32.0 favorites sort + admin data quality + migrations 0055-0056, 0.33.0 offers freshness + category drops link, 0.34.0 brand pages + migration 0057, 0.35.0 favorites alert link, 0.36.0 merchant lowest-price share + migration 0058, 0.37.0 compare share + migration 0059, 0.38.0 rating distribution + home drop categories + migrations 0060-0061, 0.39.0 alert sparklines + compare-with + migration 0062, 0.39.1 price_drops_rows + migration 0063, 0.39.2 release review follow-ups + migrations 0064-0066, 0.40.0 localized 400 page + admin product category/brand + migrations 0067-0068, 0.41.0 admin scheduled jobs + migrations 0069-0070, 0.41.1 NUL in search params fix, 0.42.0 empty search suggestions, 0.43.0 job health emails + migrations 0071-0072, 0.44.0 Despre noi page, 0.45.0 contact partnership topic + migration 0073, 0.46.0 demo catalog notice), working tree clean, everything pushed to `origin/main` (`git@github-pretzuri:catalin-it/pretzuri.git`).
  Changes waiting for the next PROD release: `docs/legal/COMPLIANCE.md` "Next PROD release".
- **DEV** (running): web `https://dev.pretzuri.ro`, API `https://api-dev.pretzuri.ro`, Mailpit
  `http://192.168.0.111:8425` (admin/admin). Migrations 0001-0074 applied on DEV.
- **PROD** (`pretzuri.ro`, `api.pretzuri.ro`) **runs 0.48.1 with real shops, indexing ON** (`NEXT_PUBLIC_NOINDEX=false`,
  founder's decision 2026-12-11, legal items 1-5 still open; see DECISIONS "Indexing on PROD"). Released on the
  founder's go: backup `backups/20261211T154049Z`, migrations 0074-0075. Demo merchants deleted,
  `WORKER_ALLOW_FIXTURES=0`, `NEXT_PUBLIC_DEMO_CATALOG=false`. 246 shops: 31 Profitshare + 215 2Performant (17 first,
  then 198 more accepted programs with feeds <= 20k products, `schedule_minutes` 1440; adult programs skipped, giant
  feeds deferred). Search Console domain property verified; sitemap resubmit + Bing import are the founder's steps.
- **2Performant account was locked** 2026-12-11 23:49 UTC by "too many failed sign-in attempts"; the founder unlocked
  it from the email link on 2026-12-12 and set a new password (stored on PROD and DEV). Worker fix: one session per
  process + 1 h pause after a refused sign-in. Sign-in tested OK and the 216 2Performant sources requeued
  2026-12-12. Credentials can be set from `C:/Users/<you>/pretzuri-secrets/2performant.txt` with
  `set-2performant-secret.sh prod <file>` (blank the file afterwards).
  Profitshare imports continue. 4 Profitshare shops return no products (coffeepoint, decolandia, depozitsolar +1):
  usually affiliation not approved yet.
- **DEV data emptied** on 2026-12-11 (founder: save space): real shops deleted; only the 3 demo merchants stay for
  the E2E specs. Shop config lives on PROD (export: `merchants` + `feed_sources` + `category_mappings` by slug).
- DNS at Cloudflare, every record "DNS only" for now (switching PROD to Proxied is my task). One Let's
  Encrypt cert in DSM covers all 5 hosts; DSM reverse-proxy rules exist for HTTP and HTTPS
  (`infra/nas/dsm-reverse-proxy.mjs`). The app does HTTP->HTTPS and www->apex in `src/proxy.ts`.
- Done recently: Romanian always default (no locale detection, no locale cookie) with a RO/EN switch; password sign-in
  by default, sign-up with terms + 16+ checkbox, password reset, sign-in with emailed code; staff roles
  admin/moderator (`/admin/staff`, migration 0037); maintenance mode with message, interval and automatic end
  (`/admin/maintenance`, 503 + Retry-After, admin/login/account exempt); price alerts below a user-chosen limit with a
  clear button; contact-form notification email (`CONTACT_NOTIFY_EMAIL`); price chart periods 7Z/30Z/3L/6L/1A/Tot with
  min/avg/max; PWA install button; out-of-range listing pages redirect to page 1; client i18n payload trimmed
  (0.7.1); one-click unsubscribe from alert emails without sign-in (0.8.0, RFC 8058); search with word prefixes
  and typo fallback (0.9.0); mobile header, skip link (0.9.1-0.9.2); DSA emails to reporters and authors (0.10.0).
- Tests: 220 unit (`npm test`); full E2E suite (specs 01-15) 165 passed / 2 data-dependent skips (home price drops:
  no recent drops on DEV) on 0.41.1 (2026-12-08, `bash infra/nas/e2e.sh dev`, removes its image afterwards).
  axe-core is MPL-2.0: not allowed (rule 13).

## 2. Work loop (repeat forever)
1. **Start of each cycle:** `bash infra/nas/dev-up.sh` if DEV is down; `bash infra/nas/cleanup.sh` (dry run) at the
   start and end of every NAS task. Only touch `pretzuri-*` projects; never prune; keep only the 4 Pretzuri images.
2. **Test like a human, not always from the start.** Pick a different area each cycle (search, category filters,
   product page, compare, /go, account, alerts, favorites, reviews, admin, maintenance, English pages, legal pages).
   Use mobile (375 px) and desktop widths, wrong and edge inputs (empty, very long, diacritics, emoji, SQL-like
   strings), back/forward buttons, reloads mid-flow, expired sessions, empty states, slow paths, keyboard only,
   screen-reader labels, dark mode. Check console errors, network 4xx/5xx and response headers. Use the Playwright
   suite (`bash infra/nas/e2e.sh dev <spec>`) and add specs for every bug found; remove the Playwright image from the
   NAS afterwards (rule 9).
3. **Fix the root cause**, add a unit and/or E2E test, then run once: `npm run typecheck`, `npm run lint`, `npm test`
   (plus `npm --prefix worker test` / `run typecheck` when the worker changed). Deploy to DEV
   (`deploy-web.sh dev`, `deploy-worker.sh dev`, `db-migrate.sh dev`, `gen-types.sh dev` as needed) and re-test live.
4. **Every user-visible change:** bump the semver version in `package.json`, add a changelog entry (en + ro, newest
   first) in `src/lib/changelog/entries.ts`, tick or add the item in `docs/ROADMAP.md`, record decisions in
   `docs/DECISIONS.md`, new legal questions in `docs/LEGAL-QUESTIONS.md`. All UI strings through next-intl (ro + en
   keys in sync); prices/dates only via `src/lib/format/`.
5. **Cross-model review before every push** of a non-trivial change (see §3).
6. **Commit in small logical commits** (English, conventional style, with the attribution trailer) and
   `git push origin main` after each finished item. Never force-push, never commit `.env*` or secrets.
7. **Every hour, a short status in Romanian:** done / in progress / blocked / next, plus the review findings that were
   fixed or rejected and why, the current version and test counts.
8. **Reuse before building:** before anything non-trivial, search GitHub/npm for existing permissive
   (MIT/BSD/Apache-2.0/ISC) solutions; say what you found and why you use it or not; record copied/bundled code in
   `THIRD_PARTY_NOTICES.md`. No GPL/AGPL/unlicensed code.
9. **Bring new ideas** that fit a Romanian price comparator, implement them on DEV and log them in ROADMAP (see §5).

## 3. Cross-model review (always, before every push of a non-trivial change)
- You are one model; get at least one independent review from a **different** model before pushing:
  - Agent tool with `model: "sonnet"` (general-purpose reviewer), and also `model: "fable"` or `model: "haiku"` for a
    second opinion on larger changes.
  - DB, RLS, RPC, auth, feed import or matching changes: also the `code-reviewer` agent (read-only).
  - Security- or GDPR-relevant changes (auth, cookies, personal data, click tracking, storage) and every PROD
    promotion: also the `security-gdpr` agent.
  - Larger changes or a batch of commits: also run `/code-review` on the diff.
- Give reviewers the **diff** (`git diff` or `git diff <base>..HEAD`), the exact files, and the relevant rules
  (AGENTS.md rules, DECISIONS sections). Do **not** give them your conclusions or what you think is fine; ask for real
  bugs, security/RLS holes, rule violations (i18n, formats, compliance, NAS rules), missing tests and edge cases,
  ranked by severity with file:line.
- Run independent reviewers in parallel (one message, several Agent calls). Keep each brief short and narrow.
- **Verify every finding yourself** (read the code, reproduce, or write a failing test). Fix the real ones, reject the
  wrong ones with a reason. Re-run tests after fixes; for a substantial fix ask for a quick re-review.
- Trivial changes (typos, docs wording, a single CSS class) may skip the review; say so in the status.

## 4. Real shop data (goal: at least 1000 real offers on DEV, spread over all categories)
- Legal sources only (rule 5): affiliate feeds (2Performant, Profitshare) and direct partner feeds. **No scraping**
  of shop websites and no use of a shop's feed without its or the network's permission. If something seems to need
  scraping, ask me first.
- The worker already imports 2Performant / Profitshare / direct XML/CSV feeds (`worker/`, `docs/FEED-FORMAT.md`,
  admin `/admin/merchants`). What is missing is the feed URLs or API credentials from my affiliate accounts.
  **Ask me once** for them (2Performant: affiliate product-feed URLs or API login; Profitshare: API user + key or feed
  URLs). Store them only in the NAS env / DB (`feed_sources`), never in git or logs.
- Check the networks' terms first (feeds allowed for price comparison, image use, link format, cookie/attribution);
  open questions go in `docs/LEGAL-QUESTIONS.md`.
- With access: list the programs I am accepted in, add the advertisers whose terms allow it, map their categories to
  our tree (`/admin/categories`), import on DEV with worker CPU/RAM limits, check matching quality (`/admin/matching`,
  GTIN first, then brand + MPN, then title similarity), fix normalization issues, and report counts per category and
  per shop.
- Without access: keep improving the pipeline with the official sample formats (streaming, validation, category
  mapping suggestions, matching thresholds, import reports) and do **not** invent "real" offers.

## 5. Idea backlog (pick, implement on DEV, log in ROADMAP)
Done in 0.11-0.18 (see ROADMAP): price drops page, merchant delivery info, search suggestions + synonyms, sitemap
index, compare differences, accessibility (keyboard, contrast, without axe), performance budget, alert digest email,
category summary text, JSON-LD, admin feed health. Declined: offline product page (DECISIONS "Review against the full
spec").

Also done (0.19-0.26): availability filters, shop products on merchant pages, similar products, share button, feed
health emails, zero-result search counts, phrase synonyms, alert variants. Full E2E green on 0.26.0 (140 passed, 2
skipped, 2026-12-08).

Next ideas (small first; all on our own data, no scraping, no new external service):
- Atom feed of the price drops page (done 0.27.0).
- Shop rating next to each offer (already existed: rating + count + shop link; rating is the second tie-breaker).
- Recently viewed products on the home page (done 0.28.0).
- Admin: clicks per shop per day (done 0.29.0).
- Price history CSV (done 0.29.0).
- Account alerts page filter/sort (done 0.30.0).

Refreshed 2026-12-08 (0.31.0):
- Favorites: price change since added (done 0.31.0).
- Favorites sort (done 0.32.0).
- Admin data-quality report (done 0.32.0).
- Category drops link (done 0.33.0).
- Offers freshness on the product page (done 0.33.0).
- Brand pages (done 0.34.0). Next idea there: brand-aware facets (shops, availability) if brand pages get traffic.

Full E2E green on 0.34.0 (150 passed, 2 skipped, 2026-12-08).

Refreshed 2026-12-08 (0.34.0):
- Home: "Popular this week" from human clicks: NEEDS A FOUNDER DECISION (clicks cannot be deduplicated without IP, so a shop could push its own products; same root as the register_click item).
- Search "Did you mean": dropped (typo tolerance of 0039 already matches near words; zero-result queries are listed for admins).
- Merchant lowest-price share (done 0.36.0).

Refreshed 2026-12-08 (0.37.0):
- Compare page share button (done 0.37.0).
- Rating distribution (done 0.38.0).
- Alert sparklines (done 0.39.0).
- Home drop categories (done 0.38.0).
- Compare-with links (done 0.39.0).

Refreshed 2026-12-08 (0.39.0):
- Performance budget as E2E spec 15 (done; all key pages well inside: HTML <= 19 KB, JS <= 236 KB gzip).
- Keyboard / a11y walk of the newer sections (done: spec 14, no issue found).
- Scale check (done 0.39.1; see DECISIONS). Follow-up when the real catalog is large: materialize the drop set
  every 15 min (price_drops 1.2 s at 50k offers with an extreme share of drops).
- Release review follow-ups (done 0.39.2).
- Localized 400 page for malformed URLs (done 0.40.0).
- Admin data-quality report links to the category / brand field (done 0.40.0; the admin product page can now set both).
- Favorites alert link (done 0.35.0).
- Brand-aware facets (shops, availability) on brand pages, if they get traffic.
- Before CPC: the `register_click` p_is_bot fix (§7, needs a decision on a server-only credential).

## 6. Guardrails (stop and ask me only for these)
- Anything on PROD, anything that costs money, or any new external service.
- A business rule that is ambiguous (ranking, paid placements, what counts as a reduction).
- Anything that would need scraping or a data source whose permission is unclear.
- Deleting anything on the NAS that is not Pretzuri's.

## 7. Open items
- **Import throughput (2026-12-14):** the PROD queue does not drain (155-158 queued; 3-8 runs/h for 246 daily
  sources). The time goes to title matching, not the API: the `titleCandidates` query (`title_norm % ...` on the GIN
  trgm index) takes ~350 ms per new row with 500k products (a common title yields ~9 000 index candidates). Options:
  a GiST trgm index with `<->` KNN ordering, a higher per-session `pg_trgm.similarity_threshold`, or skipping title
  matching when GTIN/MPN already decided. A matching change: needs tests on sample feeds + code-reviewer.
- **Duplicate feed-import jobs (2026-12-15):** `pollImportRequests` (worker/src/queue/poller.ts) treats a request
  `queued` for 6 h as a lost job and sends it again; with a backlog longer than 6 h every queued request gets a new
  pg-boss job every 6 h (884 created jobs for 302 requests on PROD). Harmless (the handler skips closed requests,
  no double import) but noisy. Fix: requeue only when pg-boss has no created/active job for that request.
  Also: a feed longer than `expireInSeconds` (3 h, e.g. fashiondays ~85k offers, 4 h) keeps running after expiry.
- **DB load spikes (2026-12-16):** pg_cron `pretzuri_refresh_price_drops` runs every 15 min and takes 1-3 min with
  600k offers (db at ~100% CPU); together with a big import (fashiondays) it caused 56 web statement timeouts in 3 h
  (category_tree 28, product_offers 9, ...). Options: refresh incrementally or every 30-60 min, cache category_tree.
  2026-12-16 16:00 UTC: 139 timeouts in 3 h (search_products 106, category_tree 31), db at ~300% CPU. Top DB time
  overall: the worker's title matching query (944k calls, 255 ms mean). `category_tree()` takes ~950 ms;
  commit 3580b2a caches it in the web app for 10 min: **not yet deployed to PROD** (needs `deploy-web.sh prod --yes`
  on the founder's go).
- **Search is too slow for anon's 3 s statement_timeout (2026-12-16):** `search_products('telefon')` takes 7-11 s
  under load, ~1 s idle. Cause: the `base` CTE filter ORs the FTS match with the typo branch
  (`not h.v and q.norm <% p.title_norm`), so the planner cannot use the search_tsv index and seq-scans all 600k
  products (583k rows removed by the join filter for "husa", which itself matches only 17.7k in 87 ms). Fix (migration,
  same results): split into the FTS branch (index) and, only when `strict_hit` is false, the typo branch, e.g. in
  plpgsql or as `union all` of two index-friendly selects; same for `search_facets`. Most web timeouts are this.
- `register_click` still takes `p_is_bot` from anon callers: fix before CPC (needs a server-only credential).
- 0.39.1 release review follow-ups done in 0.39.2 (DECISIONS "RPC load and search-miss privacy"). Legal questions
  still open: LEGAL-QUESTIONS #19. Scheduled jobs: dashboard since 0.41.0, operator email on red / recovered since 0.43.0.
- Known Next 16 behavior: a 404 (notFound() or an unknown URL) is served as an empty error shell
  (`<html id="__next_error__">`, no lang, content rendered by the client). Status 404 and noindex are right; a
  server-rendered 404 would need `global-not-found` (experimental) or a non-dynamic root layout. Not changed.
- Lawyer review of the DSA email wording: LEGAL-QUESTIONS 17.
- PROD (my tasks, by hand): `CONTACT_NOTIFY_EMAIL=...` in `/volume1/docker/pretzuri-prod/supabase/.env` (missing,
  so contact requests only show in `/admin/contact`); save the two backup encryption passwords in a password
  manager (command in `infra/nas/README.md` "Backups"; the daily encrypted USB backup runs itself); SPF/DKIM
  for the mail sender on `pretzuri.ro`; Cloudflare Proxied for `pretzuri.ro` and `www`.
- Affiliate network approval (asked 2026-12-08): legal pages, affiliate marking, feed import, matching, JSON-LD
  already exist. Founder chose (A) on 2026-12-09: "Catalog demonstrativ" notice (0.46.0); set `NEXT_PUBLIC_DEMO_CATALOG=false` in
  web-<env>.env and redeploy web once real shop feeds are imported. "Despre noi" (`/despre-noi`, no personal data) is on DEV since 0.44.0; the founder reviews the text before PROD. The "real products without affiliate
  feeds" request was cancelled by the founder.
- Profitshare (2026-12-11): site validated, contract approved, API credentials stored on DEV. Live format, signing
  and limits: `docs/FEED-FORMAT.md` "Profitshare affiliate API"; DECISIONS "Profitshare API", "One offer per shop and
  product", "First Profitshare category mapping". On DEV: 12 shops (feed sources `type='profitshare'`, url
  `https://api.profitshare.ro/affiliate-products/?filters[advertiser]=<id>`, schedule 720 min), 8 034 offers, all with
  affiliate links, 6 701 products categorized, 24 generic shop paths unmapped. 21 more advertisers have a catalog
  (`docker exec pretzuri-dev-worker-worker-1 node dist/tools/profitshare-probe.js --scan`); the big ones (FashionDays
  ~100k) wait for a decision on NAS disk / image cache. Legal: LEGAL-QUESTIONS #21 (incl. per-shop channel terms).
  The API key was visible in a screenshot (cannot be regenerated); never print it.
- 2Performant (2026-12-11): the founder has an account on businessleague.2performant.com (traffic source "Price
  Comparison Services", pretzuri.ro) and is applying to merchants (evomag.ro gave a quicklink). Feed URLs go into
  /admin/merchants by the founder (never through chat); then check the real columns against
  `worker/src/adapters/twoperformant.ts` and import. Quicklink format:
  `https://event.2performant.com/events/click?ad_type=quicklink&aff_code=<code>&unique=<id>&redirect_to=<url>`.
- PROD plan for real offers (NOT applied; each step only on the founder's explicit go): (1) release 0.47.0 per
  COMPLIANCE §4 (backup, db-migrate prod, deploy-supabase prod up, deploy-worker prod, deploy-web prod); (2) founder
  runs `set-profitshare-secret.sh prod`, then `deploy-worker.sh prod --yes`; (3) create the Profitshare merchants +
  feed sources on PROD and import (watch /admin/feeds); (4) when real offers are live: `WORKER_ALLOW_FIXTURES=0` in
  worker-prod env + redeploy worker, deactivate and then delete the demo merchants (`*-test.example.ro`; their offers,
  price history and category mappings go with them via cascade; check clicks/favorites/alerts that point to demo
  products first); (5) `NEXT_PUBLIC_DEMO_CATALOG=false` in web-prod.env + deploy-web prod; (6) separate decision on
  `NEXT_PUBLIC_NOINDEX=false` (needs enough real offers, LEGAL-QUESTIONS #20/#21 answered or accepted, Cloudflare
  Proxied). Steps 4-6 also on DEV first.
- Next PROD release: only on my explicit go (DEV changes accumulate; list new migrations in COMPLIANCE §4).
