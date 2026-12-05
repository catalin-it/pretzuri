#!/usr/bin/env node
// Create the Pretzuri reverse-proxy rules in DSM through its Web API (SYNO.Core.AppPortal.ReverseProxy).
// Run it yourself on a LAN machine; it asks for a DSM admin account, password and (if enabled) the 2FA code.
// The password is sent only to the NAS and never stored or printed.
//
//   node infra/nas/dsm-reverse-proxy.mjs          # dry run: lists the pretzuri rules and what would be created
//   node infra/nas/dsm-reverse-proxy.mjs --yes    # create the missing rules
//
// Safety: only the rules in RULES (host + HTTP/HTTPS) are created; existing rules (pretzuri or other apps) are never changed or deleted.
// New rules copy the settings of the existing `dev.pretzuri.ro` rule (HSTS, WebSocket headers, timeouts) with the
// access profile removed (PROD is public). The certificate is assigned in DSM afterwards (Security -> Certificate).
import https from "node:https";
import readline from "node:readline";

const DSM = process.env.DSM_URL ?? "https://192.168.0.111:5001";
const TEMPLATE_HOST = "dev.pretzuri.ro";
// scheme: "https" (443, HSTS) or "http" (80). HTTP rules exist only for the site hosts: the app answers them with a
// 301 to HTTPS (src/proxy.ts) and DSM keeps serving /.well-known/acme-challenge on them for Let's Encrypt. The API
// hosts get no HTTP rule (it cannot redirect, and API keys must not travel in clear text).
const RULES = [
  { description: "pretzuri-prod", fqdn: "pretzuri.ro", scheme: "https", port: 3500, publicAccess: true },
  { description: "pretzuri-prod-www", fqdn: "www.pretzuri.ro", scheme: "https", port: 3500, publicAccess: true },
  { description: "pretzuri-api-prod", fqdn: "api.pretzuri.ro", scheme: "https", port: 8500, publicAccess: true },
  { description: "pretzuri-dev", fqdn: "dev.pretzuri.ro", scheme: "https", port: 3400, publicAccess: false },
  { description: "pretzuri-api-dev", fqdn: "api-dev.pretzuri.ro", scheme: "https", port: 8400, publicAccess: false },
  { description: "pretzuri-prod-http", fqdn: "pretzuri.ro", scheme: "http", port: 3500, publicAccess: true },
  { description: "pretzuri-prod-www-http", fqdn: "www.pretzuri.ro", scheme: "http", port: 3500, publicAccess: true },
  { description: "pretzuri-dev-http", fqdn: "dev.pretzuri.ro", scheme: "http", port: 3400, publicAccess: false },
];
const apply = process.argv.includes("--yes");

// The NAS uses its own (self-signed / LE for other hosts) certificate on the LAN address: skip verification for
// this one host only.
const agent = new https.Agent({ rejectUnauthorized: false });

function post(params, token) {
  const body = new URLSearchParams(params).toString();
  const url = new URL("/webapi/entry.cgi", DSM);
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: "POST",
        agent,
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(body),
          ...(token ? { "X-SYNO-TOKEN": token } : {}),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            reject(new Error(`unexpected answer from DSM (HTTP ${res.statusCode})`));
          }
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

function ask(question, hidden = false) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    rl._writeToOutput = (s) => {
      if (s.startsWith(question)) rl.output.write(question);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (a) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(a.trim());
    }),
  );
}

function stripIds(value) {
  if (Array.isArray(value)) return value.map(stripIds);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) if (!/^(uuid|id|_key)$/i.test(k)) out[k] = stripIds(v);
    return out;
  }
  return value;
}

async function main() {
  console.log(`DSM: ${DSM} (${apply ? "APPLY" : "dry run"})`);
  const account = await ask("DSM admin account: ");
  const passwd = await ask("Password: ", true);
  const otp = await ask("2FA code (empty if not enabled): ");
  const login = await post({
    api: "SYNO.API.Auth",
    version: "6",
    method: "login",
    account,
    passwd,
    session: "webui",
    format: "sid",
    enable_syno_token: "yes",
    ...(otp ? { otp_code: otp } : {}),
  });
  if (!login.success) throw new Error(`login failed (DSM error ${login.error?.code})`);
  const sid = login.data.sid;
  const token = login.data.synotoken;
  const call = (method, extra = {}) =>
    post({ api: "SYNO.Core.AppPortal.ReverseProxy", version: "1", method, _sid: sid, ...extra }, token);

  try {
    const list = await call("list");
    if (!list.success) throw new Error(`list failed (DSM error ${list.error?.code})`);
    const entries = list.data.entries ?? [];
    // DSM frontend.protocol: 0 = HTTP, 1 = HTTPS.
    const keyOf = (fqdn, protocol) => `${String(fqdn ?? "").toLowerCase()}|${Number(protocol) === 1 ? "https" : "http"}`;
    const byKey = new Map(entries.map((e) => [keyOf(e.frontend?.fqdn, e.frontend?.protocol), e]));
    const template = byKey.get(keyOf(TEMPLATE_HOST, 1));
    if (!template) throw new Error(`template rule https://${TEMPLATE_HOST} not found; create it once in DSM by hand`);

    for (const rule of RULES) {
      const label = `${rule.scheme}://${rule.fqdn}`;
      const existing = byKey.get(`${rule.fqdn}|${rule.scheme}`);
      if (existing) {
        const port = existing.backend?.port;
        console.log(`= ${label} exists -> ${existing.backend?.fqdn}:${port}${port === rule.port ? "" : `  (expected ${rule.port}, not changed)`}`);
        continue;
      }
      const entry = stripIds(template);
      const https = rule.scheme === "https";
      entry.description = rule.description;
      entry.frontend = {
        ...entry.frontend,
        fqdn: rule.fqdn,
        port: https ? 443 : 80,
        protocol: https ? 1 : 0,
        https: { ...(entry.frontend?.https ?? {}), hsts: https },
      };
      entry.backend = { ...entry.backend, fqdn: "localhost", port: rule.port, protocol: 0 };
      if (rule.publicAccess) entry.frontend.acl = null;
      if (!apply) {
        console.log(`+ ${label} -> localhost:${rule.port} (would create)`);
        continue;
      }
      const res = await call("create", { entry: JSON.stringify(entry) });
      console.log(res.success ? `+ ${label} -> localhost:${rule.port} created` : `! ${label}: DSM error ${res.error?.code}`);
    }
    if (!apply) console.log("Dry run only. Re-run with --yes to create the missing rules.");
    else console.log("Done. Assign the certificate in DSM -> Security -> Certificate -> Settings.");
  } finally {
    await post({ api: "SYNO.API.Auth", version: "6", method: "logout", session: "webui", _sid: sid }).catch(() => {});
  }
}

main().catch((e) => {
  console.error(`error: ${e.message}`);
  process.exit(1);
});
