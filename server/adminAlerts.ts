/**
 * Admin alerts for new leads: email (via the connected Gmail) and push
 * notifications to the CRM app on phones/desktops that turned alerts on.
 *
 * Push keys (VAPID) are generated on first use and kept in the database, so
 * nothing has to be configured on the server. Every function here is
 * fire-and-forget safe: errors are logged, never thrown.
 */
import webPush from "web-push";
import { createHash } from "crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, getPool } from "./db";
import { users } from "../drizzle/schema";
import { getGmailCredentials } from "./emailService";
import { sendEmail as sendGmailEmail } from "./email";

const APP_URL = (process.env.APP_URL || "https://altamortgagecrm.net").replace(/\/$/, "");
const VAPID_SUBJECT = "mailto:noreply@altamortgagecrm.net";

export type LeadAlert = {
  title: string;              // e.g. "New lead: Jane Smith"
  lines: string[];            // details, one per line
  path?: string;              // CRM page to open, e.g. "/leads/42"
  email?: boolean;            // false = push only
};

// ─── Tables (created on startup, same pattern as the other auto-migrations) ──

let tablesReady: Promise<void> | null = null;

function ensureTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      const pool = await getPool();
      await pool.query(`CREATE TABLE IF NOT EXISTS push_settings (
        id INT PRIMARY KEY,
        publicKey VARCHAR(255) NOT NULL,
        privateKey VARCHAR(255) NOT NULL,
        createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS push_subscriptions (
        id INT AUTO_INCREMENT PRIMARY KEY,
        userId INT NOT NULL,
        endpointHash CHAR(64) NOT NULL UNIQUE,
        endpoint TEXT NOT NULL,
        p256dh VARCHAR(255) NOT NULL,
        auth VARCHAR(255) NOT NULL,
        userAgent VARCHAR(512) NULL,
        createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_push_user (userId)
      )`);
    })().catch((err) => {
      tablesReady = null; // retry next time
      throw err;
    });
  }
  return tablesReady;
}

async function run(sql: string, params: unknown[] = []): Promise<any[]> {
  await ensureTables();
  const pool = await getPool();
  const [result] = await pool.execute(sql, params as any[]);
  return Array.isArray(result) ? (result as any[]) : [];
}

// ─── VAPID keys ──────────────────────────────────────────────────────────────

let vapidCache: { publicKey: string; privateKey: string } | null = null;

async function getVapidKeys() {
  if (vapidCache) return vapidCache;
  let found = await run("SELECT publicKey, privateKey FROM push_settings WHERE id = 1");
  if (!found[0]) {
    const keys = webPush.generateVAPIDKeys();
    // INSERT IGNORE: if two requests race, the first one wins and we re-read it
    await run("INSERT IGNORE INTO push_settings (id, publicKey, privateKey) VALUES (1, ?, ?)", [
      keys.publicKey,
      keys.privateKey,
    ]);
    found = await run("SELECT publicKey, privateKey FROM push_settings WHERE id = 1");
  }
  vapidCache = { publicKey: found[0].publicKey, privateKey: found[0].privateKey };
  return vapidCache;
}

export async function getPushPublicKey(): Promise<string> {
  return (await getVapidKeys()).publicKey;
}

// ─── Subscriptions ───────────────────────────────────────────────────────────

const hashEndpoint = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex");

export async function savePushSubscription(
  userId: number,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent?: string
) {
  await run(
    `INSERT INTO push_subscriptions (userId, endpointHash, endpoint, p256dh, auth, userAgent)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE userId = VALUES(userId), p256dh = VALUES(p256dh), auth = VALUES(auth), userAgent = VALUES(userAgent)`,
    [userId, hashEndpoint(sub.endpoint), sub.endpoint, sub.keys.p256dh, sub.keys.auth, userAgent?.slice(0, 512) ?? null]
  );
}

export async function deletePushSubscription(userId: number, endpoint: string) {
  await run("DELETE FROM push_subscriptions WHERE userId = ? AND endpointHash = ?", [userId, hashEndpoint(endpoint)]);
}

async function sendPushTo(subs: any[], payload: object) {
  if (subs.length === 0) return;
  const keys = await getVapidKeys();
  const body = JSON.stringify(payload);
  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        await webPush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
          { vapidDetails: { subject: VAPID_SUBJECT, publicKey: keys.publicKey, privateKey: keys.privateKey }, TTL: 60 * 60 * 24 }
        );
      } catch (err: any) {
        // 404/410 = the phone removed this subscription; clean it up
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await run("DELETE FROM push_subscriptions WHERE id = ?", [s.id]).catch(() => {});
        } else {
          console.error("[Push] Send failed:", err?.statusCode ?? "", err?.body ?? err?.message ?? err);
        }
      }
    })
  );
}

export async function sendTestPush(userId: number) {
  const subs = await run("SELECT * FROM push_subscriptions WHERE userId = ?", [userId]);
  await sendPushTo(subs, {
    title: "Alta CRM alerts are on",
    body: "You'll get a notification here whenever a new lead comes in.",
    url: "/",
  });
  return subs.length;
}

// ─── The alert itself ────────────────────────────────────────────────────────

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export async function alertAdminsOfLead(alert: LeadAlert): Promise<void> {
  const db = await getDb();
  if (!db) return;
  const link = `${APP_URL}${alert.path ?? "/leads"}`;

  // Push to every admin's devices
  const pushTask = (async () => {
    const subs = await run(
      "SELECT s.* FROM push_subscriptions s JOIN users u ON u.id = s.userId WHERE u.role = 'admin'"
    );
    await sendPushTo(subs, {
      title: alert.title,
      body: alert.lines.join("\n"),
      url: alert.path ?? "/leads",
    });
  })().catch((err) => console.error("[Push] Lead alert failed:", err));

  // Email every admin who has an email address
  const emailTask = (async () => {
    if (alert.email === false) return;
    const creds = await getGmailCredentials();
    if (!creds) return; // Gmail not connected — nothing to send with
    const admins = await db
      .select({ email: users.email })
      .from(users)
      .where(and(eq(users.role, "admin"), isNotNull(users.email)));
    const to = Array.from(new Set(admins.map((a) => a.email!.trim()).filter(Boolean)));
    if (to.length === 0) return;
    const html = `
      <div style="font-family:Arial,sans-serif;font-size:15px;color:#222">
        <h2 style="margin:0 0 12px;color:#1d6b42">${escapeHtml(alert.title)}</h2>
        ${alert.lines.map((l) => `<p style="margin:4px 0">${escapeHtml(l)}</p>`).join("")}
        <p style="margin:20px 0 0">
          <a href="${link}" style="background:#1d6b42;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none">Open in Alta CRM</a>
        </p>
      </div>`;
    await sendGmailEmail(creds.gmailAddress, creds.appPassword, {
      from: `Alta CRM Alerts <${creds.gmailAddress}>`,
      to: to.join(", "),
      subject: alert.title,
      html,
    });
  })().catch((err) => console.error("[Email] Lead alert failed:", err));

  await Promise.allSettled([pushTask, emailTask]);
}
