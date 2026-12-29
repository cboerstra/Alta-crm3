/**
 * /api/v1 endpoints for AI agents and other apps that run ad campaigns:
 * upload media, build landing pages, create and publish campaigns, and pause,
 * stop or ask to start them.
 *
 * Every call runs the CRM's own procedures as the admin who created the key, so
 * the same rules apply as in the app (housing-ad limits, budget checks, Meta
 * publishing). On top of that:
 *   - each endpoint needs its own scope on the key;
 *   - the key's spending caps are checked on every budget change and start;
 *   - starting delivery never happens here: it records a request that an admin
 *     approves in the CRM. Pausing and stopping take effect at once;
 *   - campaign status can't be set directly, only through these actions;
 *   - every write is logged under the key's name.
 */

import path from "node:path";
import fs from "node:fs";
import express, { type Request, type Response, type Router } from "express";
import multer from "multer";
import { TRPCError } from "@trpc/server";
import { ZodError } from "zod";
import { and, eq, inArray } from "drizzle-orm";
import { appRouter } from "./routers";
import { getDb, getUserById } from "./db";
import { getAdCampaignById, updateAdCampaign } from "./marketingDb";
import { getPublicBaseUrl } from "./meta/publisher";
import { siteBaseUrl } from "./websites";
import { alertAdminsOfLead } from "./adminAlerts";
import { logApiKeyEvent, scopesOf, type ApiScope } from "./apiKeys";
import { perCampaignCapError, totalCapError, type BudgetLike } from "./apiKeyCaps";
import { adCampaigns, type AdCampaign, type ApiKey } from "../drizzle/schema";

type AuthedRequest = Request & { apiKey?: ApiKey };
type ScopeGuard = (...scopes: ApiScope[]) => express.RequestHandler;

class ApiError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

const TRPC_STATUS: Record<string, number> = {
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PRECONDITION_FAILED: 412,
  TOO_MANY_REQUESTS: 429,
};

function sendError(res: Response, err: unknown) {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.message, ...err.extra });
    return;
  }
  if (err instanceof TRPCError) {
    if (err.cause instanceof ZodError) {
      res.status(400).json({
        error: "Invalid request",
        issues: err.cause.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`),
      });
      return;
    }
    res.status(TRPC_STATUS[err.code] ?? 500).json({ error: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  console.error("[API] Agent endpoint failed:", message);
  res.status(500).json({ error: message || "Something went wrong" });
}

/** Wraps a handler: its return value is sent as JSON, and errors become clean JSON errors. */
function handle(fn: (req: AuthedRequest, res: Response) => Promise<unknown>) {
  return async (req: AuthedRequest, res: Response) => {
    try {
      const out = await fn(req, res);
      if (!res.headersSent) res.json(out ?? { ok: true });
    } catch (err) {
      sendError(res, err);
    }
  };
}

/** The CRM's procedures, run as the admin who created the key. */
async function callerFor(req: AuthedRequest, res: Response) {
  const key = req.apiKey!;
  const user = key.createdBy ? await getUserById(key.createdBy) : undefined;
  if (!user || user.role !== "admin") {
    throw new ApiError(403, "The admin who created this key no longer has admin access. Create a new key.");
  }
  return appRouter.createCaller({ req, res, user } as any);
}

function idParam(req: Request): number {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, "Invalid id");
  return id;
}

function body(req: Request): Record<string, any> {
  const b = req.body;
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new ApiError(400, "Send a JSON object body");
  return { ...b };
}

/** JSON dates arrive as strings; the CRM's procedures take Date objects. */
function datesIn(b: Record<string, any>) {
  for (const k of ["startDate", "endDate"]) {
    if (typeof b[k] === "string") {
      const d = new Date(b[k]);
      if (Number.isNaN(d.getTime())) throw new ApiError(400, `${k} must be a date such as 2027-01-31`);
      b[k] = d;
    }
  }
  return b;
}

function absolute(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith("/") ? `${getPublicBaseUrl()}${url}` : url;
}

async function pageUrl(page: { slug: string; hostSite?: string | null }) {
  return `${await siteBaseUrl(page.hostSite, getPublicBaseUrl())}/lp/${page.slug}`;
}

/** Campaign fields an outside app sees (no lead details). */
function publicCampaign(c: AdCampaign & Record<string, any>) {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    objective: c.objective,
    status: c.status,
    startRequested: c.startRequestedAt ? { at: c.startRequestedAt, waitingForApproval: true } : null,
    landingPageId: c.landingPageId,
    sequenceId: c.sequenceId,
    dailyBudget: c.dailyBudget != null ? Number(c.dailyBudget) : null,
    lifetimeBudget: c.lifetimeBudget != null ? Number(c.lifetimeBudget) : null,
    startDate: c.startDate,
    endDate: c.endDate,
    targeting: c.targeting,
    creative: c.creative,
    published: !!c.metaAdId,
    publishedPartly: !!c.metaCampaignId && !c.metaAdId,
    syncStatus: c.syncStatus,
    syncError: c.syncError,
    lastSyncedAt: c.lastSyncedAt,
    createdAt: c.createdAt,
    ...(c.totals ? { totals: c.totals } : {}),
  };
}

/** Running campaigns this key created, other than `exceptId`. */
async function runningForKey(keyId: number, exceptId?: number): Promise<AdCampaign[]> {
  const db = await getDb();
  if (!db) return [];
  const rows = await db
    .select()
    .from(adCampaigns)
    .where(and(eq(adCampaigns.createdByApiKeyId, keyId), inArray(adCampaigns.status, ["active", "scheduled"])));
  return rows.filter((c) => c.id !== exceptId);
}

function capCheck(key: ApiKey, budget: BudgetLike) {
  const err = perCampaignCapError(key.maxDailyBudget, budget);
  if (err) throw new ApiError(403, err, { code: "over_budget_cap" });
}

// Uploads: images, Reels, landing page HTML and PDFs, up to 250 MB.
const uploadsDir = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.resolve(process.cwd(), "uploads");
const KINDS: Record<string, "image" | "video" | "html" | "pdf"> = {
  ".jpg": "image", ".jpeg": "image", ".png": "image", ".gif": "image", ".webp": "image",
  ".mp4": "video", ".mov": "video", ".m4v": "video",
  ".html": "html", ".htm": "html",
  ".pdf": "pdf",
};
const fileUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      fs.mkdirSync(uploadsDir, { recursive: true });
      cb(null, uploadsDir);
    },
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 9)}${ext}`);
    },
  }),
  limits: { fileSize: 250 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (KINDS[ext]) cb(null, true);
    else cb(new ApiError(400, `File type not allowed (${ext || "no extension"}). Send JPG, PNG, GIF, WebP, MP4, MOV, HTML or PDF.`));
  },
});

export function registerAgentRoutes(api: Router, requireScope: ScopeGuard) {
  // ─── Files ────────────────────────────────────────────────────────────────
  api.post(
    "/files",
    requireScope("media:write"),
    (req, res, next) =>
      fileUpload.single("file")(req, res, (err?: unknown) => {
        if (!err) return next();
        if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
          return sendError(res, new ApiError(413, "The file is over 250 MB."));
        }
        sendError(res, err);
      }),
    handle(async (req, res) => {
      const file = req.file;
      if (!file) throw new ApiError(400, "Send the file as multipart form field 'file'.");
      const kind = KINDS[path.extname(file.originalname).toLowerCase()];
      const pathOnSite = `/uploads/${file.filename}`;
      let mediaId: number | null = null;

      // Images and videos also go in the Media Library: the campaign's folder when one is named.
      if (kind === "image" || kind === "video") {
        const caller = await callerFor(req, res);
        let folderId: number | null = null;
        const campaignId = Number(req.body?.campaignId);
        if (Number.isInteger(campaignId) && campaignId > 0) {
          const { folders } = await caller.media.folders();
          folderId = folders.find((f: any) => f.kind === "campaign" && f.adCampaignId === campaignId)?.id ?? null;
        }
        const saved = await caller.media.upload({
          fileUrl: pathOnSite,
          fileKey: file.filename,
          fileName: file.originalname,
          contentType: file.mimetype || (kind === "video" ? "video/mp4" : "image/jpeg"),
          fileSize: file.size,
          fileType: kind,
          label: typeof req.body?.label === "string" ? req.body.label.slice(0, 200) : undefined,
          folderId,
        });
        mediaId = saved.id;
      }
      await logApiKeyEvent(req.apiKey!, "file.upload", { type: "file", id: mediaId }, `${file.originalname} (${kind}, ${file.size} bytes)`);
      res.status(201);
      return { kind, path: pathOnSite, url: absolute(pathOnSite), size: file.size, mediaId };
    }),
  );

  // ─── Lookups an agent needs to fill in a campaign ─────────────────────────
  api.get("/websites", requireScope("landing_pages:read", "landing_pages:edit"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const sites = await caller.websites.list();
    return { websites: sites.map((w: any) => ({ siteKey: w.siteKey, name: w.name, baseUrl: w.baseUrl })) };
  }));

  api.get("/audiences", requireScope("campaigns:read"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const rows = await caller.audiences.list();
    return {
      audiences: rows.map((a: any) => ({ id: a.id, name: a.name, kind: a.kind ?? a.type ?? null, status: a.status ?? a.syncStatus ?? null })),
    };
  }));

  api.get("/sequences", requireScope("campaigns:read"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const rows = await caller.automations.list();
    return { sequences: rows.map((s: any) => ({ id: s.id, name: s.name, stepCount: s.stepCount ?? null })) };
  }));

  // ─── Landing pages ────────────────────────────────────────────────────────
  // Editing includes reading: a page has to be found before it can be changed.
  api.get("/landing-pages", requireScope("landing_pages:read", "landing_pages:edit"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const pages = await caller.landingPages.list();
    return {
      landingPages: await Promise.all(
        pages.map(async (p: any) => ({
          id: p.id, title: p.title, slug: p.slug, hostSite: p.hostSite, purpose: p.purpose, isActive: p.isActive,
          adCampaignId: p.adCampaignId ?? null, leadCount: p.leadCount ?? null, url: await pageUrl(p),
        })),
      ),
    };
  }));

  api.get("/landing-pages/:id", requireScope("landing_pages:read", "landing_pages:edit"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const page: any = await caller.landingPages.getById({ id: idParam(req) });
    if (!page) throw new ApiError(404, "Landing page not found");
    const { sessions: _sessions, ...rest } = page;
    return { landingPage: { ...rest, url: await pageUrl(page) } };
  }));

  api.post("/landing-pages", requireScope("landing_pages:write"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const input = body(req);
    const { id } = await caller.landingPages.create(input as any);
    await logApiKeyEvent(req.apiKey!, "landing_page.create", { type: "landing_page", id }, String(input.title ?? ""));
    res.status(201);
    return { id, url: await pageUrl({ slug: input.slug, hostSite: input.hostSite }) };
  }));

  // Keys made before "Edit landing pages" existed edit with landing_pages:write.
  api.patch("/landing-pages/:id", requireScope("landing_pages:edit", "landing_pages:write"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const id = idParam(req);
    const input = body(req);
    if (!(await caller.landingPages.getById({ id }))) throw new ApiError(404, "Landing page not found");
    await caller.landingPages.update({ ...input, id } as any);
    await logApiKeyEvent(req.apiKey!, "landing_page.update", { type: "landing_page", id }, Object.keys(input).join(", "));
    return { ok: true };
  }));

  // ─── Campaigns ────────────────────────────────────────────────────────────
  api.get("/campaigns", requireScope("campaigns:read"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const rows = await caller.adCampaigns.list(undefined);
    return { campaigns: rows.map((c: any) => publicCampaign(c)) };
  }));

  api.get("/campaigns/:id", requireScope("campaigns:read"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const c: any = await caller.adCampaigns.getById({ id: idParam(req) });
    if (!c) throw new ApiError(404, "Campaign not found");
    const canReadLeads = scopesOf(req.apiKey!).includes("leads:read");
    return {
      campaign: {
        ...publicCampaign(c),
        destinationUrl: c.destinationUrl,
        landingPage: c.landingPage ? { id: c.landingPage.id, title: c.landingPage.title, url: await pageUrl(c.landingPage) } : null,
        summary: c.summary,
        metrics: c.metrics.map((m: any) => ({
          date: m.date, impressions: m.impressions, reach: m.reach, clicks: m.clicks,
          spend: Number(m.spend), reportedLeads: m.reportedLeads,
        })),
        ...(canReadLeads
          ? { leads: c.leads.map((l: any) => ({ id: l.id, firstName: l.firstName, lastName: l.lastName, email: l.email, stage: l.stage, createdAt: l.createdAt })) }
          : {}),
      },
    };
  }));

  // Pull the latest numbers from Meta now (they also refresh every 20 minutes).
  api.post("/campaigns/:id/sync-stats", requireScope("campaigns:read"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const id = idParam(req);
    const { rows } = await caller.adCampaigns.syncMetrics({ id });
    const c: any = await caller.adCampaigns.getById({ id });
    return { daysUpdated: rows, summary: c?.summary ?? null, lastSyncedAt: c?.lastSyncedAt ?? null };
  }));

  api.post("/stats/sync", requireScope("campaigns:read"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const r = await caller.marketing.syncAllMetrics();
    return { campaigns: r.campaigns, daysUpdated: r.rows, failed: r.failed };
  }));

  api.post("/campaigns", requireScope("campaigns:write"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const input = datesIn(body(req));
    delete input.status;
    delete input.aiGenerated;
    capCheck(req.apiKey!, input);
    const { id } = await caller.adCampaigns.create({ ...input, aiGenerated: true, aiPrompt: input.aiPrompt ?? `Created by API key "${req.apiKey!.name}"` } as any);
    await updateAdCampaign(id, { createdByApiKeyId: req.apiKey!.id });
    await logApiKeyEvent(req.apiKey!, "campaign.create", { type: "campaign", id }, String(input.name ?? ""));
    res.status(201);
    return { id, status: "draft" };
  }));

  api.patch("/campaigns/:id", requireScope("campaigns:write"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const id = idParam(req);
    const input = datesIn(body(req));
    if ("status" in input) throw new ApiError(400, "Status can't be set directly. Use /publish, /start, /pause or /stop.");
    const existing = await getAdCampaignById(id);
    if (!existing) throw new ApiError(404, "Campaign not found");
    const next: BudgetLike = {
      dailyBudget: input.dailyBudget !== undefined ? input.dailyBudget : existing.dailyBudget,
      lifetimeBudget: input.lifetimeBudget !== undefined ? input.lifetimeBudget : existing.lifetimeBudget,
      startDate: input.startDate !== undefined ? input.startDate : existing.startDate,
      endDate: input.endDate !== undefined ? input.endDate : existing.endDate,
    };
    const budgetChanging = ["dailyBudget", "lifetimeBudget", "startDate", "endDate"].some((k) => k in input);
    if (budgetChanging) {
      capCheck(req.apiKey!, next);
      if (existing.status === "active" && existing.createdByApiKeyId === req.apiKey!.id) {
        const err = totalCapError(req.apiKey!.maxTotalDailyBudget, await runningForKey(req.apiKey!.id, id), next);
        if (err) throw new ApiError(403, err, { code: "over_total_cap" });
      }
    }
    await caller.adCampaigns.update({ ...input, id } as any);
    await logApiKeyEvent(req.apiKey!, "campaign.update", { type: "campaign", id }, Object.keys(input).join(", "));
    return { ok: true };
  }));

  api.post("/campaigns/:id/publish", requireScope("campaigns:publish"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const id = idParam(req);
    const existing = await getAdCampaignById(id);
    if (!existing) throw new ApiError(404, "Campaign not found");
    capCheck(req.apiKey!, existing);
    const result = await caller.adCampaigns.publish({ id });
    await logApiKeyEvent(req.apiKey!, "campaign.publish", { type: "campaign", id });
    const after = await getAdCampaignById(id);
    return { result, campaign: after ? publicCampaign(after) : null, note: "Published paused. Call /start to ask an admin to start delivery." };
  }));

  api.post("/campaigns/:id/start", requireScope("campaigns:delivery"), handle(async (req, res) => {
    const id = idParam(req);
    const key = req.apiKey!;
    const c = await getAdCampaignById(id);
    if (!c) throw new ApiError(404, "Campaign not found");
    if (c.status === "active") return { status: "active", note: "Already running." };
    if (c.status === "completed" || c.status === "archived") throw new ApiError(409, "This campaign has ended. Create a new one, or ask an admin to restart it.");
    if (c.metaCampaignId && !c.metaAdId) {
      throw new ApiError(409, "Publishing to Meta didn't finish. Call /publish again before asking to start.");
    }
    capCheck(key, c);
    const totalErr = totalCapError(key.maxTotalDailyBudget, await runningForKey(key.id, id), c);
    if (totalErr) throw new ApiError(403, totalErr, { code: "over_total_cap" });

    if (!c.startRequestedAt) {
      await updateAdCampaign(id, { startRequestedAt: new Date(), startRequestedByKeyId: key.id });
      const budget = c.dailyBudget ? `$${Number(c.dailyBudget)}/day` : c.lifetimeBudget ? `$${Number(c.lifetimeBudget)} lifetime` : "no budget set";
      alertAdminsOfLead({
        title: `Approve start: ${c.name}`,
        lines: [`"${key.name}" asks to start delivery.`, `Budget: ${budget}`],
        path: `/ad-campaigns/${id}`,
      }).catch(() => {});
      await logApiKeyEvent(key, "campaign.start_requested", { type: "campaign", id });
    }
    res.status(202);
    return { status: "awaiting_approval", note: "An admin must approve the start in the CRM. Poll GET /campaigns/:id for status." };
  }));

  api.post("/campaigns/:id/pause", requireScope("campaigns:delivery"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const id = idParam(req);
    const c = await getAdCampaignById(id);
    if (!c) throw new ApiError(404, "Campaign not found");
    if (c.startRequestedAt) await updateAdCampaign(id, { startRequestedAt: null, startRequestedByKeyId: null });
    let status: string = c.status;
    if (c.status === "active") status = (await caller.adCampaigns.setDelivery({ id, active: false })).status;
    await logApiKeyEvent(req.apiKey!, "campaign.pause", { type: "campaign", id });
    return { status };
  }));

  api.post("/campaigns/:id/stop", requireScope("campaigns:delivery"), handle(async (req, res) => {
    const caller = await callerFor(req, res);
    const id = idParam(req);
    const c = await getAdCampaignById(id);
    if (!c) throw new ApiError(404, "Campaign not found");
    if (c.startRequestedAt) await updateAdCampaign(id, { startRequestedAt: null, startRequestedByKeyId: null });
    const result = await caller.adCampaigns.stop({ id });
    await logApiKeyEvent(req.apiKey!, "campaign.stop", { type: "campaign", id });
    return result;
  }));
}

