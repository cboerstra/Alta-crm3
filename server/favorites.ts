/**
 * Homes a lead hearts on a results page (freehomesearchutah.com/weber-homes/).
 *
 *   GET  /api/v1/leads/:id/favorites?k=CODE         their favorites
 *   POST /api/v1/leads/:id/favorites                save or remove one: k, mls, address, price, broker, favorite
 *   POST /api/v1/leads/:id/favorites/visit          k, state = left | back
 *   GET  /api/v1/leads/:id/favorites/stop?k=CODE    opt out of favorites emails (asks first)
 *
 * Called from the visitor's browser, so there is no API key. Each lead has a
 * private code instead: lead ids count up, so an id alone would let anyone see
 * or change another person's favorites. A wrong code answers 404.
 */
import { randomBytes } from "crypto";
import type { Request, Response, Router } from "express";
import { and, desc, eq, isNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { leadFavoriteLinks, leadFavorites, type LeadFavorite } from "../drizzle/schema";
import { alertAdminsOfLead } from "./adminAlerts";
import { rateLimit, safeEqual } from "./_core/security";
import { websiteCors } from "./_core/websiteCors";
import { getDb, getLeadById, logActivity } from "./db";
import { sendEmail } from "./emailService";
import { isWebsiteOrigin } from "./websites";

const APP_URL = (process.env.APP_URL || "https://altamortgagecrm.net").replace(/\/$/, "");
const MINUTE = 60_000;
/** Phones report "left" when someone only switches apps, so give them time to come back. */
const LEFT_DELAY = 10 * MINUTE;
/** In case the browser never says it left. */
const IDLE_DELAY = 30 * MINUTE;
const RETRY_DELAY = 15 * MINUTE;
const GIVE_UP_AFTER = 24 * 60 * MINUTE;
const MAX_HOMES = 300;

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const money = (price: number | null) => (price ? `$${price.toLocaleString("en-US")}` : "");
const later = (ms: number) => new Date(Date.now() + ms);

// ─── The private link ────────────────────────────────────────────────────────

/** Adds the lead's id and code to an address, keeping whatever it already has. */
export function withLeadCode(url: string, leadId: number, code: string): string {
  const u = new URL(url);
  u.searchParams.set("lead", String(leadId));
  u.searchParams.set("k", code);
  return u.toString();
}

/**
 * The results page a form redirects to, or null when it isn't on one of our
 * websites. Uploaded files are out too: code can't run there, so hearts can't.
 */
export async function resultsPageUrl(redirect: unknown): Promise<string | null> {
  if (typeof redirect !== "string" || redirect.length > 500) return null;
  let u: URL;
  try { u = new URL(redirect); } catch { return null; }
  if (u.protocol !== "https:" || u.pathname.startsWith("/uploads/") || !(await isWebsiteOrigin(u.origin))) return null;
  u.searchParams.delete("lead");
  u.searchParams.delete("k");
  u.hash = "";
  return u.toString();
}

async function getLink(leadId: number) {
  const db = await getDb();
  const [link] = await db.select().from(leadFavoriteLinks).where(eq(leadFavoriteLinks.leadId, leadId)).limit(1);
  return link ?? null;
}

/** The lead's code, made on first use. */
export async function ensureLeadCode(leadId: number, resultsUrl?: string | null): Promise<string> {
  const db = await getDb();
  await db.insert(leadFavoriteLinks)
    .values({ leadId, code: randomBytes(12).toString("hex"), resultsUrl: resultsUrl ?? null })
    .onDuplicateKeyUpdate({ set: resultsUrl ? { resultsUrl } : { leadId } });
  return (await getLink(leadId))!.code;
}

// ─── Saving and reading ──────────────────────────────────────────────────────

export async function getFavorites(leadId: number): Promise<LeadFavorite[]> {
  const db = await getDb();
  return db.select().from(leadFavorites)
    .where(and(eq(leadFavorites.leadId, leadId), isNull(leadFavorites.removedAt)))
    .orderBy(desc(leadFavorites.favoritedAt), desc(leadFavorites.id));
}

// The visitor's browser sends these and they end up in emails, so no links or markup.
const plain = (max: number) => z.string().trim().max(max).regex(/^(?:[^<>@:\\]|: )*$/);
export const favoriteInput = z.object({
  mls: z.string().trim().regex(/^\w{4,16}$/),
  address: plain(255).min(5),
  price: z.coerce.number().int().min(0).max(100_000_000).optional().transform((p) => p || null),
  broker: plain(128).optional().transform((b) => b || null),
  favorite: z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]).default(true),
});

export async function saveFavorite(leadId: number, home: z.output<typeof favoriteInput>): Promise<void> {
  const db = await getDb();
  const thisHome = and(eq(leadFavorites.leadId, leadId), eq(leadFavorites.mls, home.mls));
  if (!home.favorite) {
    await db.update(leadFavorites).set({ removedAt: new Date() }).where(and(thisHome, isNull(leadFavorites.removedAt)));
    return;
  }

  const [before] = await db.select().from(leadFavorites).where(thisHome).limit(1);
  if (before && !before.removedAt) return;
  const { mls, address, price, broker } = home;
  if (!before) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(leadFavorites).where(eq(leadFavorites.leadId, leadId));
    if (Number(n) >= MAX_HOMES) return;
  }
  const [result] = await db.insert(leadFavorites)
    .values({ leadId, mls, address, price, broker, favoritedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { address, price, broker, favoritedAt: new Date(), removedAt: null } });

  const link = await getLink(leadId);
  await db.update(leadFavoriteLinks)
    .set({ changedAt: link?.changedAt ?? new Date(), emailDueAt: later(IDLE_DELAY) })
    .where(eq(leadFavoriteLinks.leadId, leadId));

  // Tell Scott once per home (affectedRows is 1 only when the row is new).
  if (result.affectedRows !== 1) return;
  const lead = await getLeadById(leadId);
  if (!lead) return;
  const name = `${lead.firstName} ${lead.lastName}`.trim();
  const facts = [money(price), `MLS #${mls}`].filter(Boolean).join(" · ");
  await logActivity({ leadId, type: "system", title: `Favorited ${address}`, content: facts });
  alertAdminsOfLead({
    title: `${name} favorited a home`,
    lines: [address, facts, ...(lead.phone ? [`Phone: ${lead.phone}`] : [])],
    path: `/leads/${leadId}?tab=favorites`,
    // A push for every home, but one email per visit.
    email: !link?.changedAt,
  }).catch(() => {});
}

/** Leaving starts the countdown to the favorites email; coming back pushes it out again. */
export async function recordVisit(leadId: number, state: "left" | "back"): Promise<void> {
  const db = await getDb();
  await db.update(leadFavoriteLinks)
    .set({ emailDueAt: later(state === "left" ? LEFT_DELAY : IDLE_DELAY) })
    .where(and(eq(leadFavoriteLinks.leadId, leadId), sql`${leadFavoriteLinks.changedAt} IS NOT NULL`));
}

// ─── The favorites email ─────────────────────────────────────────────────────

export function favoritesEmail(firstName: string, homes: LeadFavorite[], link: string, stopLink: string) {
  const row = (h: LeadFavorite) => `
      <tr><td style="padding:14px 0;border-bottom:1px solid #dfe3f5">
        ${h.price ? `<div style="font-size:20px;font-weight:bold;color:#5d7d00">${money(h.price)}</div>` : ""}
        <div style="font-size:16px;color:#222">${escapeHtml(h.address)}</div>
        <div style="font-size:13px;color:#666">MLS #${escapeHtml(h.mls)}${h.broker ? ` · Courtesy of ${escapeHtml(h.broker)}` : ""}</div>
      </td></tr>`;
  const body = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#222">
      <div style="background:#0D155D;padding:18px;text-align:center"><img src="https://freehomesearchutah.com/assets/img/equity-logo-white.png" alt="Equity Real Estate" style="height:48px"></div>
      <div style="padding:22px 18px">
        <p style="font-size:16px;margin:0 0 6px">Hi ${escapeHtml(firstName)},</p>
        <p style="font-size:16px;margin:0 0 10px">Here ${homes.length === 1 ? "is the home" : `are the ${homes.length} homes`} you saved. Your hearts will be waiting when you come back.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${homes.map(row).join("")}
        </table>
        <p style="text-align:center;margin:24px 0"><a href="${escapeHtml(link)}" style="background:#B8F23E;color:#0D155D;font-weight:bold;font-size:17px;padding:14px 26px;border-radius:8px;text-decoration:none">See my favorites</a></p>
        <p style="font-size:16px;margin:0">Want to walk through one? Reply to this email or call or text me at (801) 628-9400.</p>
      </div>
      <div style="background:#f4f6fd;padding:16px 18px;font-size:12px;line-height:1.6;color:#666">
        <strong>Scott Boerstra</strong> · Equity Real Estate · License # 5452345-SA00<br>
        C: (801) 628-9400 · sboerstra@gmail.com · 4824 S 6150 W, Hooper, UT 84315<br>
        Prices and availability change. Please confirm before relying on them.<br>
        You got this because you saved homes on FreeHomeSearchUtah.com. <a href="${escapeHtml(stopLink)}" style="color:#666">Stop these emails</a>
      </div>
    </div>`;
  return { subject: homes.length === 1 ? "The home you saved" : `Your ${homes.length} saved homes`, body };
}

/** Sends the favorites emails that are due. Runs every minute. */
export async function sendDueFavoritesEmails(): Promise<number> {
  const db = await getDb();
  const due = await db.select().from(leadFavoriteLinks)
    .where(and(lte(leadFavoriteLinks.emailDueAt, new Date()), sql`${leadFavoriteLinks.changedAt} IS NOT NULL`)).limit(50);
  let sent = 0;
  for (const link of due) {
    const mine = eq(leadFavoriteLinks.leadId, link.leadId);
    // Claim it first, so a slow send or a second server can't send it twice.
    const [claim] = await db.update(leadFavoriteLinks).set({ changedAt: null, emailDueAt: null })
      .where(and(mine, eq(leadFavoriteLinks.emailDueAt, link.emailDueAt!)));
    if (claim.affectedRows !== 1) continue;
    const [lead, homes] = await Promise.all([getLeadById(link.leadId), getFavorites(link.leadId)]);
    if (!lead?.email || link.emailsOffAt || !link.resultsUrl || homes.length === 0) continue;

    const mail = favoritesEmail(lead.firstName, homes, withLeadCode(link.resultsUrl, lead.id, link.code),
      `${APP_URL}/api/v1/leads/${lead.id}/favorites/stop?k=${link.code}`);
    if (await sendEmail({ to: lead.email, ...mail })) {
      sent++;
      await db.update(leadFavoriteLinks).set({ emailedAt: new Date() }).where(mine);
      await logActivity({
        leadId: lead.id, type: "email_sent", title: `Email sent: ${mail.subject}`,
        content: homes.map((h) => h.address).join("\n"),
      }).catch(() => {});
    } else if (Date.now() - link.changedAt!.getTime() < GIVE_UP_AFTER) {
      await db.update(leadFavoriteLinks).set({ changedAt: link.changedAt, emailDueAt: later(RETRY_DELAY) }).where(mine);
    }
  }
  return sent;
}

// ─── Routes ──────────────────────────────────────────────────────────────────

/** Must be registered before the /api/v1 API, which asks every request for an API key. */
export function registerFavoritesRoutes(app: Router) {
  const base = "/api/v1/leads/:id(\\d+)/favorites";
  app.use(base, rateLimit({ windowMs: MINUTE, max: 180 }), websiteCors(isWebsiteOrigin));

  /** Runs the handler when the lead's code is right; the results page treats 404 as "please sign up". */
  const withLead = (handler: (leadId: number, req: Request, res: Response) => Promise<unknown>) =>
    async (req: Request, res: Response) => {
      res.setHeader("Cache-Control", "no-store");
      try {
        const leadId = Number(req.params.id);
        const code = req.method === "GET" ? req.query.k : req.body?.k;
        const link = Number.isSafeInteger(leadId) && typeof code === "string" && code ? await getLink(leadId) : null;
        if (!link || !safeEqual(code as string, link.code)) {
          res.status(404).json({ error: "Not found" });
          return;
        }
        await handler(leadId, req, res);
      } catch (err) {
        console.error("[Favorites]", err instanceof Error ? err.message : err);
        res.status(500).json({ error: "Please try again." });
      }
    };

  app.get(base, withLead(async (leadId, _req, res) => {
    const favorites = await getFavorites(leadId);
    res.json({ favorites: favorites.map(({ mls, address, price, favoritedAt }) => ({ mls, address, price, favoritedAt })) });
  }));

  app.post(base, withLead(async (leadId, req, res) => {
    const home = favoriteInput.safeParse(req.body);
    if (!home.success) { res.status(400).json({ error: "Invalid home" }); return; }
    await saveFavorite(leadId, home.data);
    res.json({ ok: true, favorite: home.data.favorite });
  }));

  app.post(`${base}/visit`, withLead(async (leadId, req, res) => {
    const state = req.body?.state;
    if (state !== "left" && state !== "back") { res.status(400).json({ error: "Invalid state" }); return; }
    await recordVisit(leadId, state);
    res.status(204).end();
  }));

  // Mail scanners open links, so the link only shows a button; pressing it opts out.
  const stopPage = (content: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Favorites emails</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:60px auto;padding:0 20px;text-align:center;color:#222;font-size:17px">${content}</body></html>`;
  app.get(`${base}/stop`, withLead(async (_leadId, req, res) => {
    res.type("html").send(stopPage(`<p>Stop emails about the homes you save?</p>
<form method="post"><input type="hidden" name="k" value="${escapeHtml(String(req.query.k))}"><button style="background:#0D155D;color:#fff;border:0;border-radius:8px;padding:14px 26px;font-size:17px;cursor:pointer">Stop these emails</button></form>`));
  }));
  app.post(`${base}/stop`, withLead(async (leadId, _req, res) => {
    const db = await getDb();
    await db.update(leadFavoriteLinks).set({ emailsOffAt: new Date() }).where(eq(leadFavoriteLinks.leadId, leadId));
    res.type("html").send(stopPage("<p>Done. You won&rsquo;t get any more emails about saved homes.</p>"));
  }));
}
