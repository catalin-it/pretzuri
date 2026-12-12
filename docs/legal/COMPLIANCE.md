# Legal & compliance analysis (2026-12-01)

Scope: what Pretzuri needs legally as a **free** price comparison website run by a **private individual** (persoană
fizică, no company), first in Romania, then in other countries. Pretzuri sells nothing, takes no money from users and
processes no payments. This is an engineering analysis to prepare the site and the questions for a lawyer. It is
**not legal advice**; open points are in `docs/LEGAL-QUESTIONS.md`.

Status legend: ✅ done in code · 🟡 done, needs founder/lawyer input · ⬜ founder action outside the code · ➖ not applicable

## 1. Who the operator is (the biggest open point)

| Topic | Analysis | Status |
|---|---|---|
| Running the site as a private individual | Allowed. A free website/blog run by a person does not need a company. GDPR, DSA, e-commerce and consumer rules still apply to the person as controller/provider. | ✅ texts say "persoană fizică" |
| **Affiliate commissions = income** | The current product design has affiliate links (2Performant, Profitshare). The moment a commission is paid, the person has income: it must be declared (Declarația unică, Codul fiscal) and recurring, organised income-earning activity may require a legal form (PFA / II / SRL, OUG 44/2008, Legea 265/2022). It can also turn the operator into a "trader" under consumer law (UCPD), with more obligations. The affiliate networks' own terms may also require a company/PFA to receive payouts. **Decide with an accountant before activating any paid affiliate account.** While no commission is earned, the "nothing related to money" premise holds. | ⬜ LEGAL-QUESTIONS #13 |
| Publishing name and address | Law 365/2002 art. 5 (and the DSA contact points) require identification and a contact address of the information-society service provider. A natural person can publish a correspondence address (not necessarily the home address, to be confirmed). In Germany/Austria (Impressum, DDG §5) a full name and a deliverable postal address are required if those countries are targeted. | 🟡 Founder decision 2026-12-01: nothing published, data given on request via `/contact` (reason mandatory). **Risk:** Law 365/2002 art. 5, GDPR art. 13(1)(a) and DSA art. 11-12 expect the identity and a direct contact to be easily, directly and permanently accessible; an on-request form may not satisfy this. LEGAL-QUESTIONS #15 |
| Personal data stays out of git | The operator's name/address/email are not in git, env, the image or the pages; requests are answered by hand. | ✅ |

## 2. Romania / EU obligations

### GDPR (Reg. 2016/679) + Law 190/2018
| Requirement | Implementation | Status |
|---|---|---|
| Information notice (art. 13) | `/confidentialitate`: controller, no DPO and why, data categories, purposes + legal bases, retention, recipients/processors, transfers outside the EEA (browser push services), minimum age 16, no automated decisions, security, rights, complaint to ANSPDCP or the local EU DPA / ICO, changes. | ✅ |
| Rights of the data subject (art. 15–22) | Self-service export (JSON) and account deletion in `/cont`; other rights via the `/contact` form, answered by email within one month (procedure in `GDPR-RECORDS.md`). | ✅ |
| Records of processing (art. 30) | The <250-employee exemption does not apply to regular processing, so a register is kept: `GDPR-RECORDS.md`. | ✅ |
| Processor contract (art. 28) | Brevo (SMTP): accept Brevo's DPA in the Brevo account. Self-hosting means no other processor. | ⬜ |
| Breach notification (art. 33–34) | 72-hour procedure in `GDPR-RECORDS.md`. | ✅ |
| DPO (art. 37) | Not required (no large-scale systematic monitoring, no special categories). Stated in the policy. | ✅ |
| DPIA (art. 35) | Not required (no profiling, no tracking, no sensitive data). Re-assess if analytics, CPC per user or recommendations are added. | ✅ |
| Children | Accounts 16+ (Romania kept the default age of art. 8). Stated in terms, privacy and the sign-in note. | ✅ |
| Data minimisation | Click tracking without IP/user id/UA (rule 8), view history 90 days, raw clicks 30 days. | ✅ |
| EU representative (art. 27) | Not needed: the operator is established in the EU. | ➖ |

### ePrivacy / cookies (Law 506/2004 art. 4(5), Directive 2002/58 art. 5(3))
Inventory: `NEXT_LOCALE` (session), `sb-*-auth-token` (sign-in, ≤400 days), localStorage `pretzuri.compare`, the service
worker cache, the push subscription (opt-in, with browser permission). All are strictly necessary for a service the
user asked for, so **no consent banner is required** and none is shown (a banner without a choice would only add
friction). The cookie page `/cookie-uri` lists each item. CSP blocks third-party scripts, fonts and images, so no
third party receives the visitor's IP from our pages. **Any future analytics (even cookieless) needs consent first**:
ANSPDCP has no audience-measurement exemption like the French CNIL's. ✅

### Consumer protection (ANPC, Law 363/2007 / UCPD, OG 21/1992, Omnibus Directive 2019/2161)
| Requirement | Status |
|---|---|
| Ranking parameters of a comparison tool (UCPD art. 7(4a), P2B art. 5) — public "Cum ordonăm" page | ✅ |
| Paid placements and affiliate links clearly marked ("Promovat", "Link afiliat", `rel="sponsored nofollow"`) | ✅ |
| Omnibus reductions: 30-day lowest price shown with reductions | ✅ (LEGAL-QUESTIONS #2 open) |
| Consumer reviews: say whether/how authenticity is checked — terms state reviews are not verified purchases | ✅ |
| ANPC SAL/SOL pictograms (Ordin ANPC 449/2022) target traders selling online; Pretzuri sells nothing. The EU ODR platform (SOL) closed on 20 July 2025 (Reg. 2024/3228), so it is not linked. The footer links ANPC and the legal page links ANPC, ECC Romania and Your Europe. | 🟡 LEGAL-QUESTIONS #14 |
| Not a party to the sale; prices from feeds may be out of date — in terms | ✅ |

### E-commerce law (Law 365/2002)
Provider identification and contact (art. 5): `/informatii-legale` + operator block on privacy and terms. 🟡 (needs operator data)

### DSA (Reg. 2022/2065), coordinator in Romania: ANCOM
Pretzuri hosts user content (shop reviews), so it is a hosting service and an online platform. As a micro provider it is
exempt from art. 15 transparency reports and the art. 20–28 platform duties (art. 19), but keeps:
| Article | Implementation | Status |
|---|---|---|
| 11–12 single points of contact (authorities + users), languages | `/informatii-legale` → contact form `/contact` (ro/en), answered by email | 🟡 LEGAL-QUESTIONS #15 |
| 14 terms with content moderation rules | `/termeni` (reviews, acceptable use, account suspension) | ✅ |
| 16 notice & action for anyone | Report button (signed in) **and** the contact form without an account, with the art. 16(2) elements listed | ✅ (closes LEGAL #11 pending lawyer OK) |
| 17 statement of reasons | Admin moderation already sends it | ✅ |
| 18 report suspected crimes threatening life/safety | Procedure in `GDPR-RECORDS.md` §4 | ✅ |

### P2B (Reg. 2019/1150)
Ranking criteria public (`/cum-ordonam`). If merchants ever get contracts/accounts (merchant portal), P2B terms for
business users (notice periods, complaint handling) apply then. ✅ / ➖ for now

### Accessibility (EAA, Directive 2019/882, Law 232/2022)
Applies to e-commerce services from 28 June 2025, with an exemption for micro-enterprises providing services, and
Pretzuri concludes no consumer contracts. Not mandatory; keep WCAG 2.1 AA as good practice. ➖

### Other
- Intellectual property: brands/images only to identify offers (terms); feed image/text rights → LEGAL-QUESTIONS #3. 🟡
- Security contact: `/.well-known/security.txt` (RFC 9116) pointing to the contact form (category security). ✅
- Emails: sign-in codes and alerts are transactional (no marketing), each alert email has a link to manage/stop alerts. Marketing emails would need separate opt-in consent. ✅
- AI Act, NIS2, VAT, invoicing, payments (PSD2), age verification: not applicable (no AI system, below size thresholds, no sales, no payments). ➖

## 3. International launch

Today the catalog has Romanian shops and prices in lei; the site is open worldwide in ro/en. Being *accessible* from
abroad is not *targeting* a country. The texts already apply GDPR rights to everyone and keep foreign consumers'
mandatory protections (Rome I art. 6).

| Market | What applies when targeted (local shops, local language/currency, marketing) | What to do |
|---|---|---|
| Other EU/EEA countries | Same GDPR, DSA, UCPD/Omnibus, ePrivacy. Plus national rules: **DE/AT** Impressum (full name, deliverable address, email; fines for missing data; the on-request model does not meet it); **FR** LCEN legal notices incl. hosting provider identity, and Décret 2017-1434 on comparison sites' information duties; **IT/ES** similar e-commerce identification. Local DPA in the privacy text. | Translate legal pages, add country-specific notices, local affiliate networks (e.g. Awin, Tradedoubler), local consumer authority links. |
| United Kingdom | UK GDPR + DPA 2018 + PECR (cookie rules like the EU). If UK users are targeted: UK representative (art. 27 UK GDPR) unless processing is occasional and low risk; CMA/ASA rules on affiliate disclosure. | ICO link already in privacy. Assess the representative before targeting the UK. |
| Switzerland | nFADP (close to GDPR); a Swiss representative only for large-scale processing. | Nothing now. |
| USA | No federal privacy law; state laws (CCPA etc.) have thresholds Pretzuri does not reach; COPPA (under 13, covered by 16+); FTC Endorsement Guides (affiliate disclosure, already clear); CAN-SPAM only for commercial email. | Nothing now. |
| Rest of the world | LGPD (Brazil), PIPEDA (Canada) etc. apply only when targeting. | Decide per market. |

Recommended order: stay Romania-first, open to the world in ro/en (current state); add EU countries one by one,
each with local shops, translated legal pages and that country's notices. Do not target non-EU markets before the
operator form (section 1) is settled.

## 4. PROD readiness checklist

1. ⬜ Decide the operator form (private individual vs PFA/SRL) with an accountant, before any affiliate payout (§1).
2. ⬜ Lawyer answer on LEGAL-QUESTIONS #15 (identity available only on request); check `/admin/contact` at least weekly (no email notification yet).
3. ⬜ A mailbox to answer contact requests from (replies go out by hand).
4. ⬜ Accept Brevo's DPA in the Brevo account.
5. ⬜ Lawyer review of `/confidentialitate`, `/termeni`, `/cookie-uri`, `/informatii-legale` and LEGAL-QUESTIONS.
6. ⬜ Affiliate networks: confirm in their terms that a price comparator, `/go/` redirects and a private individual (or the chosen form) are accepted.
7. ✅ Turn indexing on (`NEXT_PUBLIC_NOINDEX=false`) only after 1–5.
   **Founder's decision 2026-12-11:** indexing turned on with items 1–5 still open (risk accepted explicitly in
   the session); items 1–5 stay to do, at the latest before the first affiliate payout.
8. ✅ After a legal text change: bump `updated` in messages (both languages) and the version/changelog.

### PROD release 0.10.0 (done 2026-12-08 on the founder's go; keep this runbook as the template for the next release)
Released from 0.3.2; backup `backups/20261206T114407Z` taken before migrating. PROD stays running. Before: PROD ran 0.3.2. Nine DB migrations since then (0033: 90-day purge of the auth audit log; 0034–0035: contact requests; 0036: contact notification email; 0037: staff roles + maintenance mode; 0038: one-click alert unsubscribe token; 0039: search prefixes + typo fallback; 0040–0041: DSA notification emails); the web app and the alerts-dispatch edge function change, the worker only got a Dockerfile label.
Before the release, put the operator's inbox in the PROD stack env by hand (never in the repo): `CONTACT_NOTIFY_EMAIL=...` in `/volume1/docker/pretzuri-prod/supabase/.env`; without it no notification is sent.
```bash
bash infra/nas/cleanup.sh                          # dry run
bash infra/nas/deploy-supabase.sh prod up --yes    # start the PROD Supabase stack (also syncs alerts-dispatch)
ssh pretzuri-nas 'sh /volume1/docker/pretzuri-prod/backup/backup-prod.sh'   # backup before the release
bash infra/nas/db-migrate.sh prod --dry-run        # expect: 0033 … 0041 only
bash infra/nas/db-migrate.sh prod --yes
bash infra/nas/deploy-web.sh prod --yes
bash infra/nas/deploy-worker.sh prod --yes
curl -s https://pretzuri.ro/api/health      # version 0.10.0, env prod
bash infra/nas/cleanup.sh                          # dry run, expect 0
```
Keep `NEXT_PUBLIC_NOINDEX=true` in `infra/nas/env/web-prod.env` until items 1–5 are done.

### PROD release 0.39.1 (done 2026-12-08 on the founder's go)
Released from 0.10.0; backup `backups/20261208T183332Z` taken before migrating. Migrations 0042-0063 applied; the
alerts-dispatch edge function and the web app changed; the worker code did not change (redeployed with the release).
Security/GDPR review before the release: no blocking or high finding; medium/low follow-ups in HANDOFF §7, legal
questions in LEGAL-QUESTIONS #19. Same commands as the 0.10.0 runbook above. `CONTACT_NOTIFY_EMAIL` is still unset
on PROD, so contact and feed-health emails are not sent there (founder's task).

### Next PROD release (pending, only on the founder's go)
Changes on DEV since 0.46.0, to list here as they accumulate:
- Already on PROD (founder's go, 2026-12-11): web rebuilt from 0.46.0 with `public/2b2d473232be6ff16c67c96fbb4c479b.html`
  (Profitshare website validation file); no other change.
- 0.47.0: migration 0074 (purge_cron_history keeps unnamed jobs); alerts-dispatch edge function (job email without the
  raw error text: `deploy-supabase.sh prod up` after db-migrate); worker (Profitshare API source; needs
  `set-profitshare-secret.sh prod` before any Profitshare feed source on PROD). Web: version/changelog only.
  Also the 2Performant API source (needs `set-2performant-secret.sh prod`; both secrets set by the founder on
  2026-12-11). With this release: demo merchants removed from PROD, `WORKER_ALLOW_FIXTURES=0`,
  `NEXT_PUBLIC_DEMO_CATALOG=false`; `NEXT_PUBLIC_NOINDEX` stays true (separate decision).
- Migration 0075 (search_products/search_facets: strict_hit materialized; searches took 4-5 s and hit the anon 3 s
  timeout = HTTP 500) applied on DEV and PROD 2026-12-11 (founder's session-wide go for PROD).
- Also on PROD by 2026-12-12 (founder's session-wide go): 0.47.1 (facet checkboxes, image job after each feed),
  `NEXT_PUBLIC_NOINDEX=false` (DECISIONS "Indexing on PROD"), 0.48.0 (Open Graph/Twitter, SearchAction, paged
  canonicals), 0.48.1 (worker: image cache alongside feed imports, socket listener leak). Nothing pending.

### PROD release 0.46.0 (done 2026-12-09 on the founder's go)
Released from 0.39.1; backup `backups/20261209T171634Z` taken before migrating. Migrations 0064-0073 applied; the
alerts-dispatch edge function and the web app changed; the worker code did not change (redeployed with the release).
Security/GDPR review before the release: no blocker; two low follow-ups (purge_cron_history and null job names; raw
pg_cron error text in the operator email) and two legal questions (LEGAL-QUESTIONS #20). Same commands as the
0.10.0 runbook. `NEXT_PUBLIC_DEMO_CATALOG=true` and `NEXT_PUBLIC_NOINDEX=true` on PROD. Demo offers link to
`*-test.example.ro` hosts, not real shops.

### Released in 0.46.0 (kept for reference)
Changes on DEV between 0.39.1 and 0.46.0:
- 0.39.2: migrations 0064-0066 (price_drop_set + pg_cron job `pretzuri_refresh_price_drops` every 15 min, fills the set
  once while migrating; rpc_throttle; record_search_miss / admin_search_misses / purge_search_misses /
  alert_current_price / alert_last_known_price replaced). Web only otherwise (types); worker and edge functions
  unchanged.
- 0.40.0: migrations 0067-0068 (admin_set_product_details); web (localized 400 page, admin product details form).
- 0.41.0: migrations 0069-0070 (admin_cron_status; pg_cron job `pretzuri_purge_cron_history` daily at 01:55); web.
- 0.41.1: web only (control characters in search parameters).
- 0.42.0: web only (empty search results suggestions).
- 0.43.0: migrations 0071-0072 (job_health_alerts, check_job_health + pg_cron job `pretzuri_job_health`,
  admin_cron_status with expected_gap_min); alerts-dispatch edge function (deploy-supabase.sh prod up) after
  db-migrate; web.
- 0.44.0: web only ("Despre noi" page `/despre-noi`, footer and sitemap link; no personal data).
- 0.45.0: migration 0073 (contact_requests category check gains `partnership`); alerts-dispatch edge function
  (deploy-supabase.sh prod up) after db-migrate; web.
- 0.46.0: web only ("Catalog demonstrativ" notice, build arg `NEXT_PUBLIC_DEMO_CATALOG`, default on; web-prod.env sets
  it to true until real shop feeds are live).

### Released in 0.39.1 (kept for reference)
Changes on DEV between 0.10.0 and 0.39.1:
- 0.11.0: migration 0042 (`price_drops`, `offer_price_period_start`, `offer_tracked_since`, `product_offers` with the
  new `history_days`; index `price_history_recorded_idx`, a plain `create index` that briefly blocks worker writes to
  `price_history`, so migrate outside an import run). Web only; worker and edge functions unchanged.
  `recent_price_drops` stays until this web app runs on PROD; drop it in a later migration.
- 0.12.0: search suggestions (web only, no migration).
- 0.13.0: compare differences (web only).
- 0.14.0: migration 0043 (`merchant_shipping_stats`, no index); web.
- 0.14.1: JSON-LD additions (web only).
- 0.14.2: alert price input accepts thousands separators (web only).
- 0.14.3: rating a11y, long-word wrapping (web only).
- 0.14.4: table scroll boxes on phones (web only).
- 0.15.0: category summary text (web only).
- 0.16.0: migration 0044 (alert digest: profile column, claim_alert_outbox, defer_alert_email, run_price_alerts),
  alerts-dispatch edge function (deploy-supabase.sh prod up), web. Order: db-migrate first, then deploy-supabase (the
  new function needs the new claim_alert_outbox shape; the old function with the new SQL would mark deferred digest
  emails done), then web.
- 0.16.1: sitemap index `/sitemap.xml` + `/sitemap/*.xml` (web only; robots.txt unchanged).
- 0.16.2: complete GDPR export past 1000 rows (web only).
- 0.16.3: image loading priority + preconnect (web only).
- 0.17.0: admin feed health (web only).
- 0.18.0: migration 0045 (search synonyms table + RPCs, new `search_prefix_tsquery`, starter groups), web. The
  "Cum ordonăm" text now mentions synonyms (P2B): migrate before or with the web deploy.
- 0.18.1: JSON-LD fixes, merchant breadcrumb (web only).
- 0.18.2: accessibility fixes (border contrast, Categories menu) (web only).
- 0.19.0: migration 0046 (search_products: p_in_stock / p_free_shipping; search_facets counts), web. The old web keeps
  working with the new function (new parameters default to false).
- 0.20.0: shop products on the merchant page (web only).
- 0.21.0: migration 0047 (`similar_products`), web.
- 0.22.0: web only (share button).
- 0.39.1: migration 0063 (`price_drops_rows`; `price_drops` and `price_drop_categories` read it; same results).
- 0.39.0: migration 0062 (`alert_price_series`, own alerts only), web (alert sparklines, compare-with links).
- 0.38.0: migrations 0060-0061 (`price_drop_categories`, public read), web (rating distribution, home drop categories).
- 0.37.0: migration 0059 (`merchant_price_stats` rewritten, same result), web (compare share, merchant note).
- 0.36.0: migration 0058 (`merchant_price_stats`, public read), web (merchant page).
- 0.35.0: web only (favorites alert link).
- 0.34.0: migration 0057 (`brand_product_counts`, public read), web (brand pages, sitemap).
- 0.33.0: web only (offers freshness line, category drops link).
- 0.32.0: migrations 0055 (`admin_quality_*` read-only admin RPCs) and 0056 (shipping report: visible offers only), web (favorites sort, admin data quality).
- 0.31.0: migration 0054 (`favorites.price_at_add` + trigger), web.
- 0.30.0: web only (alerts page filter/sort).
- 0.29.0: migrations 0052 (`admin_click_stats`) and 0053 (`rollup_clicks` 7-day window), web (admin clicks page, price history CSV).
- 0.28.0: web only (recently viewed on the home page; same view-history data and purpose).
- 0.27.0: web only (Atom feed of /reduceri).
- 0.26.0: migration 0051 (alert variants: `price_alerts.kind/ref_price`, `alert_outbox.kind/ref_price`, triggers, `evaluate_price_alerts`, `claim_alert_outbox`), alerts-dispatch edge function, web.
- 0.25.0: migration 0050 (phrase synonyms: `search_prefix_tsquery` and helpers), web (admin synonyms form).
- 0.24.0: migration 0049 (`search_misses`, cron `pretzuri_purge_search_misses`), web (search page, admin synonyms, privacy policy text updated 2026-12-08).
- 0.23.0: migration 0048 (`feed_health_alerts`, cron `pretzuri_feed_health`), alerts-dispatch edge function, web (changelog).
