#!/usr/bin/env node
// Create the Pretzuri reverse-proxy rules in DSM through its Web API (SYNO.Core.AppPortal.ReverseProxy).
// Run it yourself on a LAN machine; it asks for a DSM admin account, password and (if enabled) the 2FA code.
// The password is sent only to the NAS and never stored or printed.
//
//   node infra/nas/dsm-reverse-proxy.mjs          # dry run: lists the pretzuri rules and what would be created
//   node infra/nas/dsm-reverse-proxy.mjs --yes    # create the missing rules
//
// Safety: only the hosts in RULES are created; existing rules (pretzuri or other apps) are never changed or deleted.
// New rules copy the settings of the existing `dev.pretzuri.ro` rule (HSTS, WebSocket headers, timeouts) with the
// access profile removed (PROD is public). The certificate is assigned in DSM afterwards (Security -> Certificate).
import https from "node:https";
import readline from "node:readline";

const DSM = process.env.DSM_URL ?? "https://192.168.0.111:5001";
const TEMPLATE_HOST = "dev.pretzuri.ro";
const RULES = [
  { description: "pretzuri-prod", fqdn: "pretzuri.ro", port: 3500, publicAccess: true },
  { description: "pretzuri-prod-www", fqdn: "www.pretzuri.ro", port: 3500, publicAccess: true },
  { description: "pretzuri-api-prod", fqdn: "api.pretzuri.ro", port: 8500, publicAccess: true },
  { description: "pretzuri-dev", fqdn: "dev.pretzuri.ro", port: 3400, publicAccess: false },
  { description: "pretzuri-api-dev", fqdn: "api-dev.pretzuri.ro", port: 8400, publicAccess: false },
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
    const byHost = new Map(entries.map((e) => [String(e.frontend?.fqdn ?? "").toLowerCase(), e]));
    const template = byHost.get(TEMPLATE_HOST);
    if (!template) throw new Error(`template rule ${TEMPLATE_HOST} not found; create it once in DSM by hand`);

    for (const rule of RULES) {
      const existing = byHost.get(rule.fqdn);
      if (existing) {
        const port = existing.backend?.port;
        console.log(`= ${rule.fqdn} exists -> ${existing.backend?.fqdn}:${port}${port === rule.port ? "" : `  (expected ${rule.port}, not changed)`}`);
        continue;
      }
      const entry = stripIds(template);
      entry.description = rule.description;
      entry.frontend = { ...entry.frontend, fqdn: rule.fqdn, port: 443 };
      entry.backend = { ...entry.backend, fqdn: "localhost", port: rule.port, protocol: 0 };
      if (rule.publicAccess) entry.frontend.acl = null;
      if (!apply) {
        console.log(`+ ${rule.fqdn} -> localhost:${rule.port} (would create)`);
        continue;
      }
      const res = await call("create", { entry: JSON.stringify(entry) });
      console.log(res.success ? `+ ${rule.fqdn} -> localhost:${rule.port} created` : `! ${rule.fqdn}: DSM error ${res.error?.code}`);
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
