# Pretzuri on the NAS (Docker, shared Synology 192.168.0.111)

The NAS is shared with other apps (kissorslap-*, jellyfin, overseerr, DSM packages). Pretzuri only uses the
compose projects `pretzuri-dev`, `pretzuri-dev-web`, `pretzuri-dev-worker` (and `pretzuri-prod*` later) under
`/volume1/docker/pretzuri-*`. Never prune, never stop/rm without the project filter.

## Access
- SSH alias `pretzuri-nas` in `~/.ssh/config` (HostName 192.168.0.111, user `develope`, key `~/.ssh/seduce_nas`).
- Scripts run from the workstation (Git Bash) and use `docker compose -p <project>` over SSH.

## Day to day
| Command | What |
|---|---|
| `bash infra/nas/dev-up.sh` / `dev-down.sh` | start / stop all of DEV (stop keeps containers + data) |
| `bash infra/nas/deploy-supabase.sh dev [up]` | sync + configure (+ start) the Supabase stack |
| `bash infra/nas/deploy-web.sh dev` | build the web image on the NAS and (re)start it |
| `bash infra/nas/deploy-worker.sh dev` | build the feed worker and (re)start it |
| `bash infra/nas/db-migrate.sh dev [--dry-run]` | apply pending migrations |
| `node infra/nas/dsm-reverse-proxy.mjs [--yes]` | create the pretzuri reverse-proxy rules through the DSM API (you type the DSM admin login; dry run without `--yes`) |
| `bash infra/nas/e2e.sh dev [spec ...]` | run the Playwright suite in a throw-away container on the NAS |
| `bash infra/nas/gen-types.sh dev` | regenerate `src/lib/database.types.ts` (+ worker copy) |
| `echo "select 1;" \| bash infra/nas/psql.sh dev -tA` | ad-hoc SQL |
| `bash infra/nas/cleanup.sh [--yes]` | list (or, with `--yes`, remove) Pretzuri's unused images and test leftovers |

DEV runs only while we work; PROD (when deployed) runs permanently with `restart: unless-stopped`.

## Admin access (bootstrap)
Staff roles are never self-service. The first admin (the founder) is granted by SQL; afterwards admins manage staff
(admin / moderator, reason required, logged) in `/ro/admin/staff` (never their own role, never the last admin).
1. Create the account normally: `/ro/autentificare?mod=cont-nou` (DEV mail: Mailpit, `http://192.168.0.111:8425`).
2. Grant the role (DEV shown; PROD needs `prod --yes` and the founder's explicit go):
   ```bash
   echo "insert into public.user_roles (user_id, role)
         select id, 'admin' from auth.users where email = 'founder@example.com'
         on conflict do nothing;" | bash infra/nas/psql.sh dev -tA
   ```
3. Open `/ro/admin`: the first visit asks to enroll TOTP (QR code for any authenticator app); afterwards every new
   session asks for the 6-digit code (aal2). Non-admins and anonymous visitors get a 404.
4. Lost authenticator: delete the factor, then enroll again on the next visit:
   `echo "delete from auth.mfa_factors where user_id = (select id from auth.users where email = 'founder@example.com');" | bash infra/nas/psql.sh dev -tA`
5. Revoke by SQL: `delete from public.user_roles where user_id = (select id from auth.users where email = '...');`

Admin RPC tests (rolled back): `bash infra/nas/psql.sh dev -tA < supabase/tests/0020_admin.test.sql` (every line `ok`).

## Layout and ports (all bound to 127.0.0.1 except Mailpit; checked free on 2026-11-24)
| | DEV | PROD (reserved) |
|---|---|---|
| web (Next.js, published directly) | 3400 | 3500 |
| Supabase API gateway (Envoy) | 8400 | 8500 |
| pooler (profile `pooler`, off) | 54342 / 54343 | 54352 / 54353 |
| Mailpit UI (LAN, basic auth user `pretzuri`) | 8425 | — |

Taken by other apps (do not use): 3100, 3180, 3200, 3280, 5432, 8095–8097, 8100, 8125, 8200, 8310, 8989, 9091.
Folders: `/volume1/docker/pretzuri-dev/{supabase,web,worker}`. Secrets only in `supabase/.env` (mode 600) on the NAS.

Resource limits: the Synology kernel has no CFS quota support, so `cpus:` cannot be used; containers get
`mem_limit` plus a low `cpu_shares` weight, builds run with `nice`, and the worker limits its own concurrency.
Default Supabase services: db, auth, rest, storage, functions, api-gw, email-templates (+ mailpit on DEV).
Realtime, Studio, imgproxy and the pooler are off (profiles, see `infra/supabase/PRETZURI.md`).

## Feed worker
Compose project `pretzuri-<env>-worker` (`infra/worker/docker-compose.yml`), folder `<env folder>/worker`
(`src/`, `docker-compose.yml`, `worker.env`, `worker.secret.env`). No published ports; it joins the Supabase
network `pretzuri-<env>_default` and connects to host `db` as role `feed_worker` (table grants in migration 0006,
pg-boss tables in schema `pgboss`). Limits: `mem_limit: 768m`, `cpu_shares: 256`, Node heap 384 MB, one feed at a
time, image built with `nice`.

- `bash infra/nas/deploy-worker.sh dev`: syncs `worker/`, builds `pretzuri-worker:dev`, sets the `feed_worker`
  login (SCRAM verifier, so the password is not in the DB log), writes `worker.secret.env` (`DATABASE_URL`, mode 600,
  from `FEED_WORKER_DB_PASSWORD` in `supabase/.env`) and recreates the container. PROD needs `--yes`.
- Imports run from `import_requests` (pg_cron `enqueue_due_feeds` every 5 min for due sources, or manual):
  `echo "insert into import_requests (feed_source_id) values (<id>) on conflict do nothing;" | bash infra/nas/psql.sh dev`.
  Results: `select * from feed_runs order by id desc limit 5;` and `feed_run_errors`.
- DEV sample data: `bash infra/nas/psql.sh dev < infra/nas/seed/dev-feeds.sql` (3 test merchants, 4 feed sources
  with `https://fixtures.invalid/<file>` URLs served from `worker/fixtures` because `WORKER_ALLOW_FIXTURES=1` in
  `env/worker-dev.env`; never set it on PROD).
- Image cache: the worker also downloads product images, makes 600 px WebP thumbnails (sharp) and uploads them to
  the public Storage bucket `product-images` (migration 0031) through `http://storage:5000` with the service_role key.
  `deploy-worker.sh` copies `SERVICE_ROLE_KEY` from `supabase/.env` into `worker.secret.env` as `STORAGE_SERVICE_KEY`
  on the NAS only (mode 600, never printed). Check: `curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8400/storage/v1/object/public/product-images/<image_path>`
  returns 200. Progress: `select count(*) filter (where image_path is not null), count(*) from products;`; failed
  images: `select image_last_error, count(*) from offers where image_fail_count > 0 group by 1;`. In DEV the fixture
  image URLs are served from `worker/fixtures/images` (only with `WORKER_ALLOW_FIXTURES=1`).
- Logs: `ssh pretzuri-nas "cd /volume1/docker/pretzuri-dev/worker && /usr/local/bin/docker compose -p pretzuri-dev-worker --env-file worker.env logs --tail 50"`.

## Public access: DNS, HTTPS, DSM

**Domains (since 2026-12-05):** PROD `pretzuri.ro` (+ `www.pretzuri.ro`, redirected to the apex by the app) and
API `api.pretzuri.ro`; DEV `dev.pretzuri.ro` and API `api-dev.pretzuri.ro`. Until then the hosts were
`*-pretzuri.it-ist.ro`. The domains live only in `env/*.env` (and the E2E allowlist in `tests/e2e/helpers/env.ts`).
`api-dev` (not `api.dev`) keeps every host one level under `pretzuri.ro`, so a single `*.pretzuri.ro` wildcard
certificate would cover them.

Setup: the `pretzuri.ro` zone is at **Cloudflare** (free plan), same model as kissorslap.me / licitatzii.ro:
1. Cloudflare DNS records (all CNAME → `ds.it-ist.ro`):
   - `pretzuri.ro`, `www` → **Proxied** for PROD (orange cloud; hides nothing secret, gives CDN/DDoS protection).
     They may stay DNS only until PROD runs.
   - `api`, `dev`, `api-dev` → **DNS only**. The API must stay DNS only: GoTrue rate-limits on `X-Real-IP`
     (`AUTH_RATE_LIMIT_HEADER`), which behind the Cloudflare proxy would be a Cloudflare IP shared by everyone.
   - Cloudflare settings for the proxied hosts: SSL/TLS mode **Full (strict)** (never Flexible: the app would see
     HTTP and redirect forever); **Always Use HTTPS = Off** (the app redirects HTTP itself, and Let's Encrypt
     renewal in DSM needs plain HTTP for `/.well-known/acme-challenge`); **Email Address Obfuscation** and
     **Rocket Loader = Off** (they inject scripts that the CSP nonce blocks).
   - The web app does not use the client IP, so no code change is needed for the proxied site hosts.
2. DSM → Control Panel → Security → Certificate → Add → Let's Encrypt (done 2026-12-05): domain `pretzuri.ro`, alternative names
   `www.pretzuri.ro;api.pretzuri.ro;dev.pretzuri.ro;api-dev.pretzuri.ro` (port 80 must reach the NAS for HTTP-01).
   Then Settings → assign it to the reverse-proxy rules below.
3. DSM Reverse Proxy (Control Panel → Login Portal → Advanced → Reverse Proxy → Create), HTTPS 443 → HTTP:

| Name | Source (HTTPS, 443) | Destination (HTTP) | Access profile |
|---|---|---|---|
| pretzuri-dev | `dev.pretzuri.ro` | `localhost:3400` | LAN + home IP |
| pretzuri-api-dev | `api-dev.pretzuri.ro` | `localhost:8400` | LAN + home IP |
| pretzuri-prod | `pretzuri.ro` | `localhost:3500` | none |
| pretzuri-prod-www | `www.pretzuri.ro` | `localhost:3500` | none |
| pretzuri-api-prod | `api.pretzuri.ro` | `localhost:8500` | none |
| pretzuri-prod-http | `pretzuri.ro` (HTTP, 80) | `localhost:3500` | none |
| pretzuri-prod-www-http | `www.pretzuri.ro` (HTTP, 80) | `localhost:3500` | none |
| pretzuri-dev-http | `dev.pretzuri.ro` (HTTP, 80) | `localhost:3400` | LAN + home IP |

   The HTTP (port 80) rules exist only for the site hosts: the app answers them with a 301 to HTTPS
   (`src/proxy.ts`, only for requests that come through the proxy, i.e. with `X-Real-IP`), and DSM keeps serving
   `/.well-known/acme-challenge` on them for Let's Encrypt. The API hosts get no HTTP rule (no redirect possible,
   and API keys must not travel in clear text). `node infra/nas/dsm-reverse-proxy.mjs --yes` creates all of them.

   For each rule: enable HSTS; Custom Header → Create → WebSocket. The old `*-pretzuri.it-ist.ro` rules can be
   deleted once the new hosts answer (auth links in old emails then stop working, which is fine on DEV).
4. Apply the env change: `bash infra/nas/deploy-supabase.sh <env> up` (SITE_URL, API_EXTERNAL_URL, redirect URLs)
   and `bash infra/nas/deploy-web.sh <env>` (the public URLs are build-time). PROD needs `--yes` and the founder's go.

Plain-HTTP requests are redirected by the app (no redirect container); browsers also get HSTS after the first
HTTPS visit. If the API is ever proxied too: access profile `cloudflare-only` on
its DSM rule and `AUTH_RATE_LIMIT_HEADER=CF-Connecting-IP`.

### Check
`curl -sI https://dev.pretzuri.ro/ro` → 200; `curl -s https://dev.pretzuri.ro/api/health`;
`curl -s https://api-dev.pretzuri.ro/auth/v1/health`; PROD: `curl -sI https://www.pretzuri.ro/ro` → 301 to
`https://pretzuri.ro/ro`.

## Disk space (images and leftovers)
Pretzuri keeps exactly 4 images: `pretzuri-web:dev`, `pretzuri-web:prod`, `pretzuri-worker:dev`,
`pretzuri-worker:prod`. The Supabase / Envoy / Mailpit images are shared with other projects and are never removed.
- Every Dockerfile stage has `LABEL org.pretzuri.project="pretzuri"`, so our untagged build stages and replaced
  images can be found with `docker images -f dangling=true -f label=org.pretzuri.project=pretzuri`.
- `deploy-web.sh` / `deploy-worker.sh` remove the image they replaced and then run `cleanup.sh --yes`.
- `cleanup.sh` without `--yes` only lists what it would remove (with sizes). Run it at the start and end of every
  NAS task. It uses `docker rmi` without `-f` and never prunes.
- Untagged images built before the label existed (2026-11) carry no label: identify the owner with
  `docker run --rm --network none --entrypoint sh <id> -c 'grep -m1 "\"name\"" /app/package.json'`.
- Other projects' leftovers (licitatzii, kissorslap) are reported to the user, never removed without consent.

## Backups (PROD, when deployed)
`backup-prod.sh` runs on the NAS (DSM Task Scheduler, daily) → `/volume1/docker/pretzuri-prod/backups/<ts>/`
(`db.dump`, `storage.tar.gz`), secrets copy in `keys-backup/`, 14-day retention. Back both folders up off the NAS
(Hyper Backup, separate encrypted jobs).

## Moving to a VPS later
Everything is plain docker compose + env: copy `infra/supabase`, `infra/web`, the worker compose and the env files,
restore `db.dump` + storage, point DNS at the VPS. Nothing in the code depends on Synology.
