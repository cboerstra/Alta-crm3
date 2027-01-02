/**
 * websiteLeads.ts
 * ──────────────────────────────────────────────────────────────────────────────
 * Public REST endpoint: POST /api/website-lead
 *
 * Accepts lead submissions from altamortgagegroup.net and creates them in the
 * CRM database. Protected by a shared API key stored in the WEBSITE_API_KEY
 * environment variable on the CRM server.
 *
 * Request body (JSON):
 * {
 *   apiKey:      string   — must match WEBSITE_API_KEY env var
 *   firstName:   string
 *   lastName:    string
 *   email:       string
 *   phone?:      string
 *   source?:     string   — e.g. "contact_form", "quote_form", "apply_form"
 *   message?:    string   — the question/note from the form
 *   smsConsent?: boolean
 *   loanType?:   string   — e.g. "DSCR", "FHA", "Conventional"
 *   pageSlug?:   string   — the landing page the form is on, for forms wired by Integrate Code
 *   successRedirect?: string — where the form sends the visitor next
 *   attribution?: object — the visit's ad click details and event id, from a landing page
 * }
 *
 * Response:
 * { success: true, leadId: number, redirectUrl?: string }   on success; redirectUrl is
 *   successRedirect with the lead's id and private code, when it is on one of our websites
 * { success: false, error: string }   on failure
 */

import { alertAdminsOfLead } from "./adminAlerts";
import { safeEqual } from "./_core/security";
import { Router } from "express";
import { createLead, getLandingPageBySlug, logActivity, notifyAdminsBySms } from "./db";
import { ensureLeadCode, resultsPageUrl, withLeadCode } from "./favorites";
import { queuePageConfirmation } from "./landingConfirmation";
import { clientIpFromRequest, normalizeAttribution } from "./meta/attribution";
import { trackCapturedLead, type TrackedLandingPage } from "./meta/leadTracking";
import { getPublicBaseUrl } from "./meta/publisher";
import { isWebsiteOrigin, siteBaseUrl } from "./websites";
import { notifyOwner } from "./_core/notification";
import { sendSmsOptInConfirmation } from "./smsReminderService";

/**
 * Origins allowed to call this endpoint from a browser.
 *
 * WEBSITE_ORIGIN is a comma-separated list, e.g.
 *   WEBSITE_ORIGIN=https://altamortgagegroup.net,https://www.altamortgagegroup.net
 *
 * The sites in Settings → Websites are always allowed as well, because they
 * serve landing pages whose own forms post here.
 *
 * Note this only constrains BROWSER callers. The website's own server-side
 * forward sends no Origin header and is not subject to CORS at all, so
 * tightening this does not affect it — the API key remains the real guard.
 */
function allowedOrigins(): string[] {
  return (process.env.WEBSITE_ORIGIN ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

let warnedAboutWildcard = false;

async function applyCorsHeaders(req: { headers: Record<string, unknown> }, res: {
  setHeader: (name: string, value: string) => void;
}): Promise<void> {
  const allowed = allowedOrigins();
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;

  if (allowed.length === 0) {
    // Unconfigured. Keep the previous permissive behaviour rather than break a
    // live deployment on upgrade, but say so loudly once per process.
    if (!warnedAboutWildcard) {
      console.warn(
        "[WebsiteLead] WEBSITE_ORIGIN is not set — allowing any browser origin. " +
          "Set it to the site origin(s) to restrict this endpoint."
      );
      warnedAboutWildcard = true;
    }
    res.setHeader("Access-Control-Allow-Origin", "*");
  } else {
    res.setHeader("Vary", "Origin");
    if (origin && (allowed.includes(origin) || await isWebsiteOrigin(origin).catch(() => false))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
    }
  }
  // An origin that is set but not allowed gets no CORS header, so the browser
  // blocks the response.

  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

/** The live landing page a form was sent from, and the domain it is served on. */
async function findFormPage(pageSlug: unknown) {
  if (typeof pageSlug !== "string" || !pageSlug) return null;
  const page = await getLandingPageBySlug(pageSlug);
  if (!page?.isActive) return null;
  return { page, site: new URL(await siteBaseUrl(page.hostSite, getPublicBaseUrl())).hostname };
}

export function registerWebsiteLeadRoute(app: Router) {
  // Allow preflight OPTIONS requests from the configured website origin(s)
  app.options("/api/website-lead", async (req, res) => {
    await applyCorsHeaders(req, res);
    res.status(204).end();
  });

  app.post("/api/website-lead", async (req, res) => {
    await applyCorsHeaders(req, res);
    try {
      const {
        apiKey,
        firstName,
        lastName,
        email,
        phone,
        source = "website_form",
        message,
        smsConsent = false,
        loanType,
        pageSlug,
        successRedirect,
        attribution,
      } = req.body ?? {};

      // ── API Key validation ──────────────────────────────────────────────────
      const expectedKey = process.env.WEBSITE_API_KEY;
      if (!expectedKey) {
        console.error("[WebsiteLead] WEBSITE_API_KEY is not set in environment variables.");
        res.status(500).json({ success: false, error: "Server configuration error." });
        return;
      }
      if (!apiKey || typeof apiKey !== "string" || !safeEqual(apiKey, expectedKey)) {
        res.status(401).json({ success: false, error: "Unauthorized: invalid API key." });
        return;
      }

      // ── Input validation ────────────────────────────────────────────────────
      if (!firstName || typeof firstName !== "string" || firstName.trim().length === 0) {
        res.status(400).json({ success: false, error: "firstName is required." });
        return;
      }
      if (!lastName || typeof lastName !== "string" || lastName.trim().length === 0) {
        res.status(400).json({ success: false, error: "lastName is required." });
        return;
      }
      if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ success: false, error: "A valid email address is required." });
        return;
      }

      // ── Build campaign tag ──────────────────────────────────────────────────
      const from = await findFormPage(pageSlug);
      const site = from?.site ?? "altamortgagegroup.net";
      const campaignParts: string[] = [site];
      if (loanType) campaignParts.push(loanType);
      const campaign = from?.page.campaignTag || campaignParts.join(" — ");

      // ── Create lead in CRM ──────────────────────────────────────────────────
      const leadId = await createLead({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone?.trim() || undefined,
        source,
        campaign,
        landingPageId: from?.page.id,
        // A landing page's own type decides whether this is a real estate or mortgage lead.
        leadType: from ? undefined : "mortgage",
        smsConsent: Boolean(smsConsent),
        contactOptIn: Boolean(smsConsent),
        stage: "new_lead",
      });

      // ── Log initial activity ────────────────────────────────────────────────
      const noteLines: string[] = [
        `Lead submitted via ${site}`,
        ...(from ? [`Landing page: ${from.page.title}`] : []),
        `Form: ${source.replace(/_/g, " ")}`,
      ];
      if (loanType) noteLines.push(`Loan type of interest: ${loanType}`);
      if (message?.trim()) noteLines.push(`Message: ${message.trim()}`);

      await logActivity({
        leadId,
        type: "system",
        title: "Lead captured from website",
        content: noteLines.join("\n"),
      });

      // ── Their private link to the results page ──────────────────────────────
      // The lead is already saved, so a problem here must not fail the form.
      let resultsUrl: string | null = null;
      let redirectUrl: string | undefined;
      try {
        resultsUrl = await resultsPageUrl(successRedirect);
        if (resultsUrl) redirectUrl = withLeadCode(resultsUrl, leadId, await ensureLeadCode(leadId, resultsUrl));
      } catch (err) {
        resultsUrl = null;
        console.error("[WebsiteLead] Results link failed:", err);
      }

      // ── The landing page's own confirmation email and PDF ───────────────────
      // The lead is already saved, so a problem here must not fail the form.
      if (from) {
        await queuePageConfirmation(from.page, { id: leadId, firstName: firstName.trim(), lastName: lastName.trim() }, resultsUrl)
          .catch((err) => console.error("[WebsiteLead] Confirmation email failed:", err));
      }

      // ── Record the ad it came from and report the lead to Meta (non-blocking) ─
      // Doesn't start the campaign's nurture sequence: these forms never have.
      if (from) {
        const visit = attribution && typeof attribution === "object" ? attribution : {};
        trackCapturedLead({
          leadId,
          page: from.page as TrackedLandingPage,
          attribution: normalizeAttribution(visit, {
            ip: clientIpFromRequest(req),
            userAgent: req.headers["user-agent"] ?? null,
          }),
          eventId: typeof visit.eventId === "string" ? visit.eventId.slice(0, 128) : undefined,
          enroll: false,
        }).catch((err) => console.error("[WebsiteLead] Attribution tracking failed:", err));
      }

      // ── 10DLC: send opt-in confirmation SMS if consent given ────────────────
      if (smsConsent && phone?.trim()) {
        sendSmsOptInConfirmation(leadId, phone.trim()).catch(() => {});
      }

      // ── Notify owner (non-blocking) ─────────────────────────────────────────
      notifyOwner({
        title: `New Lead from ${site}`,
        content: `${firstName.trim()} ${lastName.trim()} (${email.trim()}) submitted the ${source.replace(/_/g, " ")} on ${site}${loanType ? ` — Interested in: ${loanType}` : ""}`,
      }).catch(() => {/* non-critical */});

      // ── Notify admins via SMS (non-blocking) ────────────────────────────────
      const smsBody = [
        `New website lead: ${firstName.trim()} ${lastName.trim()}`,
        phone ? `Phone: ${phone.trim()}` : null,
        `Email: ${email.trim()}`,
        loanType ? `Loan: ${loanType}` : null,
        `Source: ${site}`,
      ].filter(Boolean).join(" | ");
      notifyAdminsBySms(smsBody).catch(() => {/* non-critical */});

      // Email + app push to admins (fire-and-forget)
      alertAdminsOfLead({
        title: `New lead: ${firstName.trim()} ${lastName.trim()}`,
        lines: [
          `From: ${site} (${source.replace(/_/g, " ")})`,
          phone ? `Phone: ${phone.trim()}` : null,
          `Email: ${email.trim()}`,
          loanType ? `Interested in: ${loanType}` : null,
        ].filter(Boolean) as string[],
        path: `/leads/${leadId}`,
      }).catch(() => {});

      res.status(200).json({ success: true, leadId, redirectUrl });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[WebsiteLead] Error creating lead:", msg);
      res.status(500).json({ success: false, error: "Failed to create lead. Please try again." });
    }
  });
}
