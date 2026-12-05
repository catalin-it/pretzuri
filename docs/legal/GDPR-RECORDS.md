# GDPR records and procedures (controller: the operator, a private individual)

Controller: the operator (private individual); identity not published, given on request via `/contact`. No DPO, no EU representative
needed. Keep this file up to date when a feature adds or changes processing. Last review: 2026-12-01.

## 1. Record of processing activities (art. 30 GDPR)

| # | Activity | Data subjects | Data | Purpose | Legal basis | Recipients | Retention | Where |
|---|---|---|---|---|---|---|---|---|
| 1 | User accounts & sign-in | Registered users | email, password hash (optional), display name (optional), auth logs | Provide the account | Art. 6(1)(b); logs 6(1)(f) | Brevo (sign-in code emails) | Until account deletion; auth logs per GoTrue defaults | Supabase Auth (NAS, RO) |
| 2 | Favorites | Registered users | product ids | Feature requested | 6(1)(b) | – | Until deletion | Postgres |
| 3 | Price alerts | Registered users | target price, channels, push endpoint + keys | Notify price drops | 6(1)(b); push: 6(1)(a) | Brevo; browser push services (Google, Mozilla, Apple, possibly outside the EEA) | Until deleted / account deletion | Postgres |
| 4 | View history | Registered users | viewed products + time | "Recently viewed" | 6(1)(b) | – | 90 days (pg_cron) | Postgres |
| 5 | Shop reviews & moderation | Review authors, reporters | review text, rating, moderation log, DSA reports | Publish reviews, DSA | 6(1)(f), 6(1)(c) | Public (published reviews only) | While needed for moderation / DSA | Postgres |
| 6 | Click counting (/go) | Visitors | offer, page type, bot flag (no personal data) | Statistics | not personal data | – | raw 30 days, then daily aggregates | Postgres |
| 7 | Contact form + email replies | Anyone using /contact | category, name, email, reason, optional URL; reply emails | Requests for the operator's data, GDPR/DSA requests, authorities, complaints, security | 6(1)(c), 6(1)(f) | – | `contact_requests` 12 months after handling (pg_cron, 0034); replies as long as needed + proof | Postgres; operator mailbox |
| 8 | Technical security logs | Visitors | IP, time, request; auth log: IP, email, action | Security, debugging | 6(1)(f) | – | auth.audit_log_entries 90 days (pg_cron, 0033); web/worker container logs 3×10 MB rotation; DSM proxy logs per DSM settings | NAS (DSM reverse proxy, containers) |

Security measures (art. 32): HTTPS, RLS on every table, no service_role key on the client, admin MFA, password hashes,
CSP without third-party resources, NAS access limited to the operator, PROD backups (`infra/nas/backup-prod.sh`).

## 2. Data subject requests (art. 12–22)

1. Request arrives through `/contact` (listed at `/admin/contact`) or via `/cont` for export/deletion (self-service).
2. Verify identity proportionately: reply from the account's email address, or sign-in to the account. Ask for no more
   data than needed.
3. Answer within **one month** (extendable by two months for complex requests, telling the person within the first month).
4. Access/portability: the `/cont` JSON export covers accounts 1–5. Erasure: account deletion cascades (`on delete cascade`) to the
   user's rows; DSA reports keep the report but drop the reporter (`on delete set null`). Note the request and the answer date in a private log (not in git).
5. If refused: explain why and mention the right to complain to ANSPDCP.

## 3. Personal data breach (art. 33–34)

1. Contain: stop the affected service (`dev-down.sh` / stop the `pretzuri-prod*` project only), rotate secrets
   (JWT secret, SMTP, VAPID if exposed).
2. Assess within 24 h: what data, how many people, likely consequences.
3. If there is a risk to people: notify **ANSPDCP within 72 hours** of becoming aware (online form on dataprivacy.ro),
   even with partial information, then complete it.
4. If the risk is high: inform the affected users by email in plain language (what happened, likely consequences,
   what we did, what they can do, contact).
5. Document every breach (even when not notified): facts, effects, remedial action.

## 4. DSA notices and authority orders

- Notices arrive via the report button (admin moderation screen) or the contact form, category DSA (`/admin/contact`).
- Contact-form notices: answer by email to confirm receipt, check the art. 16(2) elements, decide without undue delay, tell the notifier the
  decision; if content is removed, the author gets a statement of reasons (art. 17) from the admin screen.
- Orders from authorities (art. 9–10): confirm receipt and act/report back to the issuing authority.
- Information giving rise to suspicion of a criminal offence threatening life or safety (art. 18): report promptly
  to the Romanian police / prosecutor (112 for emergencies).

## 5. Processors

| Processor | Service | Location | DPA |
|---|---|---|---|
| Brevo (Sendinblue SAS) | SMTP for sign-in codes and alerts | EU (France) | ⬜ accept in the Brevo account |
