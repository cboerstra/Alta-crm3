/**
 * REST API for outside apps: /api/v1
 *
 * Authenticate with an API key from Settings → API Keys, sent as
 *   Authorization: Bearer alta_…      or      X-API-Key: alta_…
 * Server-to-server only: no CORS headers, so browsers can't call it (a key in
 * a web page would be visible to anyone).
 *
 *   GET  /api/v1/ping         check a key
 *   POST /api/v1/leads        create a lead                (scope leads:write)
 *   GET  /api/v1/leads        list leads, newest first     (scope leads:read)
 *   GET  /api/v1/leads/:id    one lead                     (scope leads:read)
 *
 * Campaign, landing page and file endpoints for AI agents: see publicApiAgent.ts.
 */

import express, { type Request, type Response, type NextFunction, type Router } from "express";
import { z } from "zod";
import { alertAdminsOfLead } from "./adminAlerts";
import { rateLimit } from "./_core/security";
import { createLead, getLeadById, getLeads, logActivity } from "./db";
import { sendSmsOptInConfirmation } from "./smsReminderService";
import { findActiveKey, keyFromHeaders, logApiKeyEvent, scopesOf, type ApiScope } from "./apiKeys";
import { registerAgentRoutes } from "./publicApiAgent";
import type { ApiKey, Lead } from "../drizzle/schema";

type AuthedRequest = Request & { apiKey?: ApiKey };

const STAGES = ["new_lead", "registered", "attended", "no_show", "consultation_booked", "under_contract", "closed"] as const;

const str = (max: number) => z.string().trim().max(max);
export const leadInput = z
  .object({
    firstName: str(128).optional(),
    lastName: str(128).optional(),
    /** Full name, split into first and last when those aren't given. */
    name: str(256).optional(),
    email: z.string().trim().toLowerCase().email().max(320),
    phone: str(32).optional(),
    source: str(128).optional(),
    campaign: str(128).optional(),
    message: str(5000).optional(),
    smsConsent: z.boolean().optional(),
    utmSource: str(128).optional(),
    utmMedium: str(128).optional(),
    utmCampaign: str(128).optional(),
    utmContent: str(128).optional(),
    utmTerm: str(128).optional(),
  })
  .transform((v) => {
    let first = v.firstName ?? "";
    let last = v.lastName ?? "";
    if (!first && v.name) {
      const parts = v.name.split(/\s+/);
      first = parts.shift() ?? "";
      if (!last) last = parts.join(" ");
    }
    return { ...v, firstName: first, lastName: last };
  })
  .refine((v) => v.firstName.length > 0, { message: "firstName (or name) is required", path: ["firstName"] });

/** The fields of a lead an outside app sees. */
export function publicLead(l: Lead) {
  return {
    id: l.id,
    firstName: l.firstName,
    lastName: l.lastName,
    email: l.email,
    phone: l.phone,
    source: l.source,
    campaign: l.campaign,
    stage: l.stage,
    smsConsent: !!l.smsConsent,
    utmSource: l.utmSource,
    utmMedium: l.utmMedium,
    utmCampaign: l.utmCampaign,
    createdAt: l.createdAt,
  };
}

/** Lets a request through when its key has any one of these permissions. */
function requireScope(...scopes: ApiScope[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.apiKey || !scopesOf(req.apiKey).some((s) => scopes.includes(s))) {
      res.status(403).json({ error: `This API key doesn't have the ${scopes.join(" or ")} permission.` });
      return;
    }
    next();
  };
}

export function registerPublicApi(app: Router) {
  const api = express.Router();

  // Failed key checks are limited per IP; good keys get their own budget below.
  const badKeyLimit = rateLimit({ windowMs: 60_000, max: 30 });
  api.use(async (req: AuthedRequest, res, next) => {
    const key = keyFromHeaders(req.headers as Record<string, unknown>);
    const row = key ? await findActiveKey(key).catch(() => null) : null;
    if (!row) {
      badKeyLimit(req, res, () =>
        res.status(401).json({ error: "Missing or invalid API key. Send it as 'Authorization: Bearer <key>'." }),
      );
      return;
    }
    req.apiKey = row;
    next();
  });
  api.use(rateLimit({ windowMs: 60_000, max: 120, key: (req) => `key:${(req as AuthedRequest).apiKey?.id}` }));

  api.get("/ping", (req: AuthedRequest, res) => {
    res.json({ ok: true, key: req.apiKey!.name, scopes: scopesOf(req.apiKey!) });
  });

  api.post("/leads", requireScope("leads:write"), async (req: AuthedRequest, res) => {
    const parsed = leadInput.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid lead", issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
      return;
    }
    const v = parsed.data;
    try {
      const source = v.source || "api";
      const leadId = await createLead({
        firstName: v.firstName,
        lastName: v.lastName,
        email: v.email,
        phone: v.phone || undefined,
        source,
        campaign: v.campaign || undefined,
        smsConsent: !!v.smsConsent,
        contactOptIn: !!v.smsConsent,
        stage: "new_lead",
        utmSource: v.utmSource,
        utmMedium: v.utmMedium,
        utmCampaign: v.utmCampaign,
        utmContent: v.utmContent,
        utmTerm: v.utmTerm,
      });
      await logActivity({
        leadId,
        type: "system",
        title: "Lead created through the API",
        content: [`API key: ${req.apiKey!.name}`, `Source: ${source}`, v.message ? `Message: ${v.message}` : null]
          .filter(Boolean)
          .join("\n"),
      });
      await logApiKeyEvent(req.apiKey!, "lead.create", { type: "lead", id: leadId }, `${v.firstName} ${v.lastName}`.trim());
      if (v.smsConsent && v.phone) sendSmsOptInConfirmation(leadId, v.phone).catch(() => {});
      alertAdminsOfLead({
        title: `New lead: ${v.firstName} ${v.lastName}`.trim(),
        lines: [`From: ${req.apiKey!.name} (API)`, v.phone ? `Phone: ${v.phone}` : null, `Email: ${v.email}`].filter(
          Boolean,
        ) as string[],
        path: `/leads/${leadId}`,
      }).catch(() => {});
      const lead = await getLeadById(leadId);
      res.status(201).json({ lead: lead ? publicLead(lead) : { id: leadId } });
    } catch (err) {
      console.error("[API] Create lead failed:", err instanceof Error ? err.message : err);
      res.status(500).json({ error: "Couldn't create the lead. Try again." });
    }
  });

  api.get("/leads", requireScope("leads:read"), async (req, res) => {
    const q = z
      .object({
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).default(0),
        stage: z.enum(STAGES).optional(),
        source: z.string().max(128).optional(),
        search: z.string().max(128).optional(),
      })
      .safeParse(req.query);
    if (!q.success) {
      res.status(400).json({ error: "Invalid query", issues: q.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
      return;
    }
    const { items, total } = await getLeads(q.data);
    res.json({ leads: items.map(publicLead), total, limit: q.data.limit, offset: q.data.offset });
  });

  api.get("/leads/:id", requireScope("leads:read"), async (req, res) => {
    const id = Number(req.params.id);
    const lead = Number.isInteger(id) ? await getLeadById(id) : undefined;
    if (!lead) {
      res.status(404).json({ error: "Lead not found" });
      return;
    }
    res.json({ lead: publicLead(lead) });
  });

  registerAgentRoutes(api, requireScope);

  api.use((_req, res) => res.status(404).json({ error: "Not found" }));
  // Bad JSON bodies and other errors come back as JSON, not an HTML page.
  api.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err?.type === "entity.parse.failed" ? 400 : Number(err?.status) || 500;
    res.status(status).json({ error: status === 400 ? "The request body isn't valid JSON." : err?.message || "Something went wrong" });
  });
  app.use("/api/v1", api);
}
