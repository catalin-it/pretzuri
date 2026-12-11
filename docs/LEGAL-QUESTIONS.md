# Open legal questions

For the founder and a lawyer. Agents add questions here instead of assuming. Mark answers with the date and source.

1. **Operator identity:** legal entity, address, CUI, contact and DPO (if any) for the privacy policy, terms and
   imprint.
2. **Omnibus:** we show, per offer, the lowest price of the last 30 days from our own history. Is it allowed to
   show the feed's "old price" / discount percentage before we have 30 days of history for that offer, or should we
   hide reductions until then? Who is responsible for the reference price: the shop or us as a comparator?
3. **Product images and descriptions:** may we store, resize and serve feed images (and texts) from our own storage
   under the 2Performant and Profitshare terms and the shops' terms?
4. **P2B (Reg. 2019/1150) and consumer law:** wording of the public "How we rank" page; required disclosure of
   affiliate remuneration and of promoted positions on listings (not only on the product page).
5. **Affiliate network terms:** any restrictions on price comparison use, link cloaking via `/go/`, brand bidding,
   or showing the same shop's offers from two networks.
6. **DSA:** are we an "online platform" for merchant reviews? Required notice & action flow, statement of reasons,
   internal complaint handling, contact point, transparency reporting thresholds.
7. **Reviews:** verification of "real customer" claims (Omnibus rules on consumer reviews): we cannot verify
   purchases; how to disclose this.
8. **Retention:** proposed 90 days for view history, raw clicks aggregated daily and deleted after 30 days,
   price history kept indefinitely (no personal data). OK?
9. **Cookies/consent:** only essential cookies (session, locale), no third-party tracking. Is a banner still needed,
   or only an information page?
10. **Price alert emails/push:** consent wording and unsubscribe requirements (ePrivacy / Romanian Law 506/2004).
    Current state (Phase 4): the email links to `/cont/alerte` (sign-in required) plus a `List-Unsubscribe` header to
    the same page; is a no-login one-click unsubscribe (RFC 8058) required for these transactional alerts?
11. **DSA notices without an account:** review reports currently require sign-in. Must notice & action (Art. 16) be
    open to anyone (e.g. a form with an email address)?
12. **Privacy/Terms texts (v0.3.2):** operator identity is still a placeholder (`LegalOperator.*` in messages).
    Please review: retention wording for security logs (auth server default) and for reviews / moderation log /
    DSA reports ("as long as needed", no fixed period yet), Brevo as processor (DPA signed?), and whether
    browser push services (Google/Apple, possibly outside the EU) need extra transfer wording.
13. **Operator form and affiliate income (2026-12-01):** the founder runs Pretzuri as a private individual (no
    company) and the service takes no money from users. Affiliate commissions (2Performant, Profitshare) would be
    income: how is it taxed for a private individual, is a PFA/II/SRL required for recurring affiliate income
    (OUG 44/2008), do the networks pay private individuals, and does it make the operator a "trader" under consumer
    law? Until answered, no paid affiliate account is activated. See `docs/legal/COMPLIANCE.md` §1.
14. **ANPC pictograms:** Ordin ANPC 449/2022 (SAL/SOL pictograms) targets traders selling online. Pretzuri sells
    nothing and the EU ODR platform closed on 2025-07-20. Is the footer/legal-page link to ANPC, ECC Romania and
    Your Europe enough, or must the SAL pictogram be shown anyway?
15. **Publishing the operator's address:** Law 365/2002 art. 5 and the DSA contact points require identification.
    May a private individual publish a correspondence address (or a mailbox service) instead of the home address?
    For DE/AT targeting the Impressum needs a deliverable postal address.

Status update 2026-12-01: #1 operator is a private individual. Founder decision: name, address and email are NOT
published; they are given on request via the contact form `/contact` (reason mandatory), which is also the GDPR/DSA/
authority contact. Lawyer: is an on-request form compatible with Law 365/2002 art. 5 ("direct and permanent
access"), GDPR art. 13(1)(a) (identity of the controller) and DSA art. 11-12? See #15. #9 answered by design: only strictly necessary cookies/storage, no banner, `/cookie-uri` page (lawyer to
confirm). #11 notices are now also accepted by email without an account (`/informatii-legale`, art. 16(2) elements
listed); lawyer to confirm this is enough. #12 legal texts rewritten for a private individual; the draft banner was
removed (the texts are the operator's current version, pending lawyer review).
16. **Pre-PROD review 2026-12-01:** (a) legal basis for view history: contract (current text) or legitimate interest
    with opt-out? (b) Is the operator still a micro/small "enterprise" exempt from DSA art. 20 (internal complaint
    system) once affiliate commissions are earned (linked to #13)? Meanwhile the terms offer re-review by email,
    art. 21 out-of-court bodies and courts. (c) If Cloudflare proxying is enabled later, add Cloudflare as a processor
    with US transfer wording.
17. **DSA emails (0.10.0, 2026-12-06):** the receipt/decision emails to reporters and the statement-of-reasons email
    to review authors (texts in `supabase/functions/alerts-dispatch/text.ts`, `noticeMessage`) were written by the
    agent from DSA art. 16-17. Lawyer to confirm the wording, the redress list (re-review by contact form, art. 21
    bodies, courts; art. 20 internal complaint system depends on #16b), and the 180-day retention of the email queue.
    Also (security-gdpr review, 2026-12-06): (a) art. 17(3)(d) asks for the legal provision when content is removed
    as illegal; the email now says "illegal content (as reported) and our terms" — does staff have to cite the
    exact provision? (b) Queue rows are deleted with the account (FK cascade), so the proof of notice handling goes
    with it: may we keep them after deletion (GDPR art. 17(3)(b)/(e)), and is 180 days enough given the 6-month
    window of art. 20? Should they appear in the art. 15 data export? (c) Micro-enterprise exemptions (art. 19:
    art. 20 internal complaints, art. 24(5) transparency database). (d) Legal basis of the author email: art.
    6(1)(c) legal obligation or 6(1)(b) contract?
18. **Zero-result search counts (0.24.0, 2026-12-08):** daily counts of normalized search texts that found nothing
    (`search_misses`, no identifiers, PII-looking texts dropped, 90 days, legitimate interest). Lawyer to confirm
    this is outside GDPR or adequately covered by the privacy policy wording, and that no balancing test document
    (LIA) is needed beyond DECISIONS "Zero-result searches".
19. **Pre-PROD review 0.39.1 (2026-12-08):** (a) "any drop" alerts say "Before: X" (our last known price) next to
    the new price; can that comparison count as a reduction announcement under Omnibus / Law 449/2003 art. 4 even
    though Pretzuri is not the trader? (b) Is legitimate interest enough for the zero-result search counts (#18), or
    do we need a documented balancing test (LIA)? Texts with digits, emails or URLs are dropped, but a person's name
    or a street address typed as a search could still be stored for up to 90 days. (c) Does the Atom feed of price
    drops (percentages, shop names, links) fit the 2Performant / Profitshare terms on republishing feed data?
20. **Pre-PROD review 0.46.0 (2026-12-09):** (a) PROD shows a sample catalog (fictitious shops and prices, links to
    `*-test.example.ro`) under a site-wide "Catalog demonstrativ" notice while affiliate networks review the site. Is
    the notice enough to avoid a misleading commercial practice (Law 363/2007), or should the demo catalog be hidden
    from the public? (b) "Run by a private individual", identity only on request through the contact form: does this
    still satisfy Law 365/2002 art. 5 and DSA art. 11-12 once affiliate income starts (see #13, #15)?
21. **Profitshare terms for a price comparator (2026-12-11, https://profitshare.ro/ro/terms):** the terms have no
    clause on price comparison sites, product images or republishing product data. Open points: (a) art. 4.12 forbids
    modifying or shortening affiliate codes except through link shorteners such as bitly. Our `/go/<offer>` redirect
    sends the visitor to the unchanged tracking link (302): is that a shortener in their sense, or must we ask
    Profitshare for written confirmation (art. 4.8 "other promotion methods")? (b) art. 4.13(b) forbids links that do
    not say clearly where they lead: every offer shows the shop name and price next to the button; enough? (c) art.
    4.13(a) forbids links to offers that are no longer valid: offers missing from an import are expired and hidden at
    the next run (feed schedule, default 6 h); is that delay acceptable? (d) section 11 asks the affiliate to tell
    visitors that Profitshare receives their data (IP, time, browser, affiliate id on the redirect) and to get consent
    for cookies "including Profitshare's". The privacy page already says that the affiliate network may set its own
    cookies after the click; Pretzuri itself sets no Profitshare cookie. Must Profitshare be named as a recipient, and
    is a consent step needed before `/go` although the cookie is set on profitshare.ro, not on our domain? (e) product
    images: the API returns shop images and Profitshare thumbnails; we cache thumbnails in our storage. Allowed? (f)
    #19c (Atom feed of price drops) is not covered by the terms either: ask Profitshare in writing. (g) art. 4.9 lets
    each shop restrict promotion channels: the API does not say which shops allow price comparators. Before PROD, check
    every advertiser's program terms in the account (or ask Profitshare for the list) and list only the allowed ones.
