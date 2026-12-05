# Session handoff (prompt for a new Claude Code session)

Paste the block below as the first message of a new session in `c:\AI\pretzuri`, ideally as
`/loop <block>` so the session paces itself and keeps going.

---

Continue Pretzuri development without stopping, on DEV only. Reply to me in Romanian; code, commits and docs in English.
Read `AGENTS.md`, `CLAUDE.md`, `docs/ROADMAP.md`, the last sections of `docs/DECISIONS.md` and this file first.

**State (2026-12-05):** version 0.7.0, everything committed and pushed to `origin/main`. DEV runs at
`https://dev.pretzuri.ro` (API `https://api-dev.pretzuri.ro`, Mailpit `http://192.168.0.111:8425` admin/admin).
PROD (`pretzuri.ro`) is stopped on 0.3.2. Do not touch it without my explicit go in the current session; the release
runbook is in `docs/legal/COMPLIANCE.md` §4 (migrations 0033-0037). DNS is at Cloudflare and every record is DNS only
for now. One Let's Encrypt cert in DSM covers all 5 hosts, and the DSM reverse-proxy rules exist (HTTP + HTTPS).
Done recently: Romanian always default with a RO/EN switch; password sign-in by default, sign-up and reset; staff roles
admin/moderator (`/admin/staff`); maintenance mode (`/admin/maintenance`); clearer price-alert button; contact
notification email; price chart periods; PWA install button.

**Work loop (repeat forever):**
1. `bash infra/nas/dev-up.sh` if DEV is down; `bash infra/nas/cleanup.sh` (dry run) at start and end.
2. Test like a human, not always from the start: open pages on mobile and desktop widths, wrong inputs, back button,
   slow paths, empty states, English pages, keyboard only. Use the Playwright suite (`bash infra/nas/e2e.sh dev <spec>`)
   plus new specs for what you find. Remove the Playwright image from the NAS afterwards (rule 9).
3. Fix what you find (root cause), add a test, run typecheck + lint + unit tests, deploy to DEV, re-test.
4. Every user-visible change: bump the version, add a changelog entry (en + ro), tick ROADMAP, record decisions.
5. Commit in small logical commits and `git push origin main` after each finished item (never force-push).
6. Every hour, give me a short status in Romanian: done / in progress / blocked / next.
7. Before building anything non-trivial, search GitHub/npm for existing permissive (MIT/BSD/Apache-2.0/ISC)
   solutions, say what you found and why you use it or not, and record bundled code in `THIRD_PARTY_NOTICES.md`.
8. Cross-model review, always: before every push of a non-trivial change, get an independent review from other
   models. Run a reviewer subagent on a different model than yours (Agent tool with `model: "sonnet"` and also
   `model: "fable"` or `"haiku"`; for DB, auth, import or matching changes use the `code-reviewer` agent), give it the
   diff and the relevant rules (AGENTS.md), not your conclusions. For larger changes also run `/code-review`.
   Verify each finding yourself, fix the real ones, and say in the hourly status which findings were fixed or
   rejected and why.
9. Bring new ideas and features that fit a Romanian price comparator (examples: tokenized one-click unsubscribe for
   alerts, "price dropped" badges, merchant ratings page, better search (synonyms, typo tolerance), sitemap split,
   compare improvements, accessibility audit, performance budget). Implement them on DEV and log them in ROADMAP.

**Real shop data (goal: at least 1000 real offers on DEV, spread over all categories):**
- Legal sources only (AGENTS rule 5): affiliate feeds (2Performant, Profitshare) and direct partner feeds. **No
  scraping** of shop websites and no use of a shop's feed without its or the network's permission. If something
  seems to need scraping, ask me first.
- The worker already imports 2Performant / Profitshare / direct XML/CSV feeds (`worker/`, `docs/FEED-FORMAT.md`,
  admin `/admin/merchants`). What is missing is the feed URLs or API credentials from my affiliate accounts. Ask me
  once for them (2Performant: affiliate product-feed URLs or API login; Profitshare: API user + key or feed URLs).
  Store them only in the NAS env / DB (`feed_sources`), never in git. Check the networks' terms first: feeds for
  price comparison, image use, link format; open questions go in `docs/LEGAL-QUESTIONS.md`.
- With access: research the networks' APIs (programs, product feeds), add the advertisers whose terms allow it,
  map their categories to our tree (`/admin/categories`), import on DEV, check matching quality (`/admin/matching`),
  and report counts per category.
- Without access: keep improving the import pipeline with the official sample formats and do not invent "real"
  offers.

**Open items:** `register_click` still takes `p_is_bot` from anon callers (fix before CPC; needs a server-only
credential); DSA reporter emails (receipt and decision) for in-app review reports; Brevo SMTP + `CONTACT_NOTIFY_EMAIL`
on PROD; mail sender on `pretzuri.ro` (SPF/DKIM) later.
