// alerts-dispatch: drains public.alert_outbox (migration 0012) and sends price alerts by Web Push and email.
// Called by the database (pg_net, kick_alerts_dispatch()) at http://functions:9000/alerts-dispatch with header
// x-alerts-secret. FUNCTIONS_VERIFY_JWT=false, so the shared secret is the only guard: anything without the exact
// secret is rejected first. Logs carry status codes only (never endpoints, keys, emails or bodies).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";
import nodemailer from "npm:nodemailer@7.0.10";
import { z } from "npm:zod@3.25.76";
import {
  contactNotifyMessage,
  digestItems,
  digestMessage,
  emailMessage,
  feedHealthMessage,
  jobHealthMessage,
  isAllowedPushEndpoint,
  noticeMessage,
  pushPayload,
  timingSafeEqual,
} from "./text.ts";

const BATCH_SIZE = 50;
const MAX_PER_INVOCATION = 500;
const TTL_SECONDS = 24 * 60 * 60;

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const SECRET = env("ALERTS_DISPATCH_SECRET");
const SUPABASE_URL = env("SUPABASE_URL");
const SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const VAPID_SUBJECT = env("VAPID_SUBJECT");
const VAPID_PUBLIC_KEY = env("VAPID_PUBLIC_KEY");
const VAPID_PRIVATE_KEY = env("VAPID_PRIVATE_KEY");
const SMTP_HOST = env("SMTP_HOST");
const SMTP_PORT = Number(env("SMTP_PORT") || "587");
const SMTP_USER = env("SMTP_USER");
const SMTP_PASS = env("SMTP_PASS");
const SMTP_FROM = env("SMTP_ADMIN_EMAIL");
const SMTP_SENDER_NAME = env("SMTP_SENDER_NAME") || "Pretzuri";
const SITE_URL = env("SITE_URL");
// Operator inbox for contact-form notifications (NAS env only, never in the repo for PROD). Unset = no email.
const CONTACT_NOTIFY_EMAIL = env("CONTACT_NOTIFY_EMAIL");

const Sub = z.object({
  id: z.union([z.number(), z.string()]).transform(Number),
  endpoint: z.string(),
  p256dh: z.string().min(1),
  auth: z.string().min(1),
});
const Notice = z.object({
  id: z.union([z.number(), z.string()]).transform(Number),
  kind: z.enum(["dsa_receipt", "dsa_decision", "review_decision"]),
  email: z.string().nullable(),
  locale: z.string().nullable(),
  merchant_name: z.string(),
  reason: z.string().nullable(),
  outcome: z.string().nullable(),
  decision: z.string().nullable(),
  report_id: z.union([z.number(), z.string()]).nullable().transform((v) => (v === null ? null : Number(v))),
  created_at: z.string(),
  via_notice: z.boolean().optional(),
  review_removed: z.boolean().optional(),
});
const Pending = z.object({
  id: z.union([z.number(), z.string()]).transform(Number),
  category: z.string(),
  created_at: z.string(),
});
const FeedHealthRow = z.object({
  id: z.union([z.number(), z.string()]).transform(Number),
  feed_source_id: z.union([z.number(), z.string()]).transform(Number),
  feed_name: z.string(),
  merchant_name: z.string(),
  state: z.enum(["bad", "ok"]),
  detail: z.string(),
  created_at: z.string(),
});
const JobHealthRow = z.object({
  id: z.union([z.number(), z.string()]).transform(Number),
  jobname: z.string(),
  state: z.enum(["bad", "ok"]),
  detail: z.string(),
  message: z.string().nullable(),
  created_at: z.string(),
});
const Row = z.object({
  outbox_id: z.union([z.number(), z.string()]).transform(Number),
  alert_id: z.union([z.number(), z.string()]).transform(Number),
  user_id: z.string(),
  locale: z.string().nullable(),
  email: z.string().nullable(),
  send_push: z.boolean(),
  send_email: z.boolean(),
  email_deferred: z.boolean().optional().default(false),
  digest: z.boolean().optional().default(false),
  product_slug: z.string(),
  product_title: z.string(),
  merchant_name: z.string().nullable(),
  price: z.union([z.number(), z.string()]).transform(Number),
  target_price: z.union([z.number(), z.string()]).transform(Number),
  kind: z.enum(["target", "drop", "stock"]).optional().default("target"),
  ref_price: z.union([z.number(), z.string()]).nullable().optional().transform((v) => (v == null ? null : Number(v))),
  subscriptions: z.array(Sub).nullable().transform((v) => v ?? []),
  unsubscribe_token: z.string().nullable().optional(),
});
type Row = z.infer<typeof Row>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

function makeTransport() {
  const secure = SMTP_PORT === 465;
  const starttls = SMTP_PORT === 587;
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure,
    requireTLS: starttls,
    ignoreTLS: !secure && !starttls,
    auth: SMTP_USER && SMTP_PASS ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

type Transport = ReturnType<typeof makeTransport>;

async function sendPush(row: Row) {
  const dead: number[] = [];
  const used: number[] = [];
  const errors: string[] = [];
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return { ok: false, dead, used, errors: ["vapid_missing"] };
  const payload = pushPayload(row);
  for (const sub of row.subscriptions) {
    if (!isAllowedPushEndpoint(sub.endpoint)) {
      dead.push(sub.id);
      continue;
    }
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
        TTL: TTL_SECONDS,
        urgency: "normal",
        topic: `alert${row.alert_id}`.slice(0, 32),
      });
      used.push(sub.id);
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) dead.push(sub.id);
      else errors.push(`push:${status ?? (e as { code?: string }).code ?? "error"}`);
    }
  }
  // Done when nothing is left to retry (delivered somewhere, or every subscription is gone, or there were none).
  return { ok: errors.length === 0 || used.length > 0, dead, used, errors };
}

async function sendEmail(transport: Transport, row: Row) {
  if (!row.email) return { ok: true, errors: [] as string[] };
  const mail = emailMessage(row, SITE_URL);
  try {
    await transport.sendMail({
      from: { name: SMTP_SENDER_NAME, address: SMTP_FROM },
      to: row.email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      // RFC 8058: mail clients POST "List-Unsubscribe=One-Click" to the HTTPS URL.
      headers: mail.oneClickUrl
        ? { "List-Unsubscribe": `<${mail.oneClickUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
        : { "List-Unsubscribe": `<${mail.unsubscribeUrl}>` },
    });
    return { ok: true, errors: [] as string[] };
  } catch (e) {
    return { ok: false, errors: [`email:${(e as { responseCode?: number; code?: string }).responseCode ?? (e as { code?: string }).code ?? "error"}`] };
  }
}

async function sendDigest(transport: Transport, rows: Row[]) {
  const to = rows[0]?.email;
  if (!to) return { ok: true, errors: [] as string[] };
  const mail = digestMessage(rows, SITE_URL, rows[0]?.digest ?? false);
  try {
    await transport.sendMail({
      from: { name: SMTP_SENDER_NAME, address: SMTP_FROM },
      to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
      headers: { "List-Unsubscribe": `<${mail.unsubscribeUrl}>` },
    });
    return { ok: true, errors: [] as string[] };
  } catch (e) {
    return { ok: false, errors: [`email:${(e as { responseCode?: number; code?: string }).responseCode ?? (e as { code?: string }).code ?? "error"}`] };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const provided = req.headers.get("x-alerts-secret") ?? "";
  if (SECRET.length < 16 || !timingSafeEqual(provided, SECRET)) return json({ error: "unauthorized" }, 401);
  if (!SUPABASE_URL || !SERVICE_KEY || !SITE_URL) {
    console.error("alerts-dispatch misconfigured: missing env");
    return json({ error: "misconfigured" }, 500);
  }
  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT) {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  }
  const supabase = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const transport = SMTP_HOST && SMTP_FROM ? makeTransport() : null;

  const totals = { rows: 0, push: 0, email: 0, failed: 0, dead: 0 };
  while (totals.rows < MAX_PER_INVOCATION) {
    const { data, error } = await supabase.rpc("claim_alert_outbox", { p_limit: BATCH_SIZE });
    if (error) {
      console.error("claim_alert_outbox failed", error.code ?? "");
      return json({ error: "claim_failed", ...totals }, 500);
    }
    const parsed = z.array(Row).safeParse(data ?? []);
    if (!parsed.success) {
      console.error("claim_alert_outbox returned an unexpected shape");
      return json({ error: "bad_batch", ...totals }, 500);
    }
    if (parsed.data.length === 0) break;
    // 1. Push, per row (always immediate).
    const state = new Map<number, { pushOk: boolean; emailOk: boolean; errors: string[]; dead: number[]; used: number[] }>();
    for (const row of parsed.data) {
      totals.rows++;
      const st = { pushOk: !row.send_push, emailOk: !row.send_email && !row.email_deferred, errors: [] as string[], dead: [] as number[], used: [] as number[] };
      if (row.send_push) {
        const r = await sendPush(row);
        st.pushOk = r.ok;
        st.dead = r.dead;
        st.used = r.used;
        st.errors.push(...r.errors);
        totals.push += r.used.length;
        totals.dead += r.dead.length;
      }
      state.set(row.outbox_id, st);
    }
    // 2. Email, one message per user: a single alert keeps the regular email (with one-click unsubscribe); several
    //    alerts of the same user in one batch (the daily digest, or several at once) become one digest email.
    const byUser = new Map<string, Row[]>();
    for (const row of parsed.data) {
      if (!row.send_email) continue;
      byUser.set(row.user_id, [...(byUser.get(row.user_id) ?? []), row]);
    }
    for (const group of byUser.values()) {
      let ok = false;
      const errs: string[] = [];
      if (!transport) errs.push("smtp_missing");
      else {
        const items = digestItems(group);
        const r = items.length === 1 ? await sendEmail(transport, items[0]) : await sendDigest(transport, items);
        ok = r.ok;
        errs.push(...r.errors);
        if (r.ok) totals.email++;
      }
      for (const row of group) {
        const st = state.get(row.outbox_id)!;
        st.emailOk = ok;
        st.errors.push(...errs);
      }
    }
    // 3. Complete. A deferred digest email gives its attempt back (only when the push part succeeded, so a failing
    //    push still runs out of attempts instead of being retried every 15 minutes) and the row waits for 08:00.
    for (const row of parsed.data) {
      const st = state.get(row.outbox_id)!;
      if (row.email_deferred && st.pushOk) {
        const { error: dErr } = await supabase.rpc("defer_alert_email", { p_outbox_id: row.outbox_id });
        if (dErr) console.error("defer_alert_email failed", dErr.code ?? "");
      }
      if (!st.pushOk || !st.emailOk) {
        if (!row.email_deferred || !st.pushOk) totals.failed++;
      }
      const { error: cErr } = await supabase.rpc("complete_alert_outbox", {
        p_outbox_id: row.outbox_id,
        p_push_ok: st.pushOk,
        p_email_ok: row.email_deferred ? false : st.emailOk,
        p_error: st.errors.length ? st.errors.slice(0, 5).join(",") : null,
        p_dead_subscription_ids: st.dead,
        p_used_subscription_ids: st.used,
      });
      if (cErr) console.error("complete_alert_outbox failed", cErr.code ?? "");
    }
  }
  const contact = await notifyContact(supabase, transport);
  const notices = await sendNotices(supabase, transport);
  const feedHealth = await notifyFeedHealth(supabase, transport);
  const jobHealth = await notifyJobHealth(supabase, transport);
  return json({ ...totals, contact, notices, feedHealth, jobHealth });
});

// One summary email per run for contact requests not yet notified (migration 0036). Marked only after sending.
async function notifyContact(
  supabase: ReturnType<typeof createClient>,
  transport: Transport | null,
): Promise<number | string> {
  if (!transport || !CONTACT_NOTIFY_EMAIL) return "off";
  const { data, error } = await supabase.rpc("pending_contact_notifications", { p_limit: 50 });
  if (error) {
    console.error("pending_contact_notifications failed", error.code ?? "");
    return "error";
  }
  const parsed = z.array(Pending).safeParse(data ?? []);
  if (!parsed.success || parsed.data.length === 0) return 0;
  const mail = contactNotifyMessage(parsed.data, SITE_URL);
  try {
    await transport.sendMail({
      from: { name: SMTP_SENDER_NAME, address: SMTP_FROM },
      to: CONTACT_NOTIFY_EMAIL,
      subject: mail.subject,
      text: mail.text,
    });
  } catch (e) {
    console.error("contact notify email failed", (e as { responseCode?: number }).responseCode ?? "");
    return "email_failed";
  }
  const { error: mErr } = await supabase.rpc("mark_contact_notified", { p_ids: parsed.data.map((r) => r.id) });
  if (mErr) console.error("mark_contact_notified failed", mErr.code ?? "");
  return parsed.data.length;
}

// One summary email per run for feed health changes (migration 0048) to the operator inbox. Marked only after
// sending; without SMTP or an inbox the rows stay pending (retried by check_feed_health for 7 days).
async function notifyFeedHealth(
  supabase: ReturnType<typeof createClient>,
  transport: Transport | null,
): Promise<number | string> {
  if (!transport || !CONTACT_NOTIFY_EMAIL) return "off";
  const { data, error } = await supabase.rpc("pending_feed_health_notifications", { p_limit: 50 });
  if (error) {
    console.error("pending_feed_health_notifications failed", error.code ?? "");
    return "error";
  }
  const parsed = z.array(FeedHealthRow).safeParse(data ?? []);
  if (!parsed.success) {
    console.error("pending_feed_health_notifications returned an unexpected shape");
    return "bad_batch";
  }
  if (parsed.data.length === 0) return 0;
  const mail = feedHealthMessage(parsed.data, SITE_URL);
  try {
    await transport.sendMail({
      from: { name: SMTP_SENDER_NAME, address: SMTP_FROM },
      to: CONTACT_NOTIFY_EMAIL,
      subject: mail.subject,
      text: mail.text,
    });
  } catch (e) {
    console.error("feed health email failed", (e as { responseCode?: number }).responseCode ?? "");
    return "email_failed";
  }
  const { error: mErr } = await supabase.rpc("mark_feed_health_notified", { p_ids: parsed.data.map((r) => r.id) });
  if (mErr) console.error("mark_feed_health_notified failed", mErr.code ?? "");
  return parsed.data.length;
}

// Scheduled job health (migration 0071): same flow as the feed health emails.
async function notifyJobHealth(
  supabase: ReturnType<typeof createClient>,
  transport: Transport | null,
): Promise<number | string> {
  if (!transport || !CONTACT_NOTIFY_EMAIL) return "off";
  const { data, error } = await supabase.rpc("pending_job_health_notifications", { p_limit: 50 });
  if (error) {
    console.error("pending_job_health_notifications failed", error.code ?? "");
    return "error";
  }
  const parsed = z.array(JobHealthRow).safeParse(data ?? []);
  if (!parsed.success) {
    console.error("pending_job_health_notifications returned an unexpected shape");
    return "bad_batch";
  }
  if (parsed.data.length === 0) return 0;
  const mail = jobHealthMessage(parsed.data, SITE_URL);
  try {
    await transport.sendMail({
      from: { name: SMTP_SENDER_NAME, address: SMTP_FROM },
      to: CONTACT_NOTIFY_EMAIL,
      subject: mail.subject,
      text: mail.text,
    });
  } catch (e) {
    console.error("job health email failed", (e as { responseCode?: number }).responseCode ?? "");
    return "email_failed";
  }
  const { error: mErr } = await supabase.rpc("mark_job_health_notified", { p_ids: parsed.data.map((r) => r.id) });
  if (mErr) console.error("mark_job_health_notified failed", mErr.code ?? "");
  return parsed.data.length;
}

// DSA notifications (migration 0040): receipt / decision to reporters, statement of reasons to review authors.
// Without SMTP the rows stay pending (and are retried by the cron kick once SMTP works).
async function sendNotices(
  supabase: ReturnType<typeof createClient>,
  transport: Transport | null,
): Promise<number | string> {
  if (!transport) return "off";
  let sent = 0;
  for (let round = 0; round < 10; round++) {
    const { data, error } = await supabase.rpc("claim_notification_outbox", { p_limit: BATCH_SIZE });
    if (error) {
      console.error("claim_notification_outbox failed", error.code ?? "");
      return "error";
    }
    const parsed = z.array(Notice).safeParse(data ?? []);
    if (!parsed.success) {
      console.error("claim_notification_outbox returned an unexpected shape");
      return "bad_batch";
    }
    if (parsed.data.length === 0) break;
    let failed = false;
    for (const row of parsed.data) {
      let result: "sent" | "skipped" | "retry" = "skipped";
      if (row.email) {
        const mail = noticeMessage(row, SITE_URL);
        try {
          await transport.sendMail({
            from: { name: SMTP_SENDER_NAME, address: SMTP_FROM },
            to: row.email,
            subject: mail.subject,
            text: mail.text,
          });
          sent++;
          result = "sent";
        } catch (e) {
          result = "retry";
          failed = true;
          console.error("notice email failed", (e as { responseCode?: number }).responseCode ?? "");
        }
      }
      // No address: nothing to send, the row is closed as skipped (not as sent).
      const { error: cErr } = await supabase.rpc("complete_notification_outbox", { p_id: row.id, p_result: result });
      if (cErr) console.error("complete_notification_outbox failed", cErr.code ?? "");
    }
    // SMTP trouble: leave the retries to the next run instead of burning the attempts now.
    if (failed) break;
  }
  return sent;
}
