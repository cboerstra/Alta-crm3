import { z } from "zod";
import { alertAdminsOfLead } from "../adminAlerts";
import { protectedProcedure, publicProcedure, router } from "../_core/trpc";
import {
  createLead, findLeadForPage, getLeads, getLeadById, updateLead, updateLeadStage,
  logActivity, getActivityByLeadId, updateLeadScore,
  getLandingPageBySlug, getWebinarById, getWebinarSessionById,
  createEmailReminder, createSmsReminder, deleteLead, deleteLeads, notifyAdminsBySms,
  sendLeadNotifications, getSmsTemplate, getLandingPageLogos, getCommunicationsLog,
} from "../db";
import { invokeLLM } from "../_core/llm";
import { notifyOwner } from "../_core/notification";
import { sendSmsOptInConfirmation } from "../smsReminderService";
import { attributionInputSchema, clientIpFromRequest, normalizeAttribution } from "../meta/attribution";
import { trackCapturedLead, reportLeadConversion } from "../meta/leadTracking";
import { runTrigger } from "../automations/engine";
import { LEAD_TYPES } from "@shared/leadType";
import { findSearchHome } from "../propertyPages";
import { consentSatisfied, type ConsentPage } from "@shared/landingConsent";

/** Plain text typed in the editor keeps its line breaks once a logo makes the email HTML. */
export function plainTextToHtml(text: string): string {
  if (/<[a-z][\s\S]*>/i.test(text)) return text;
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;color:#333;max-width:600px;">${escaped.replace(/\n/g, "<br>")}</div>`;
}

const stageEnum = z.enum([
  "new_lead", "registered", "attended", "no_show",
  "consultation_booked", "under_contract", "closed",
]);

export const leadsRouter = router({
  list: protectedProcedure
    .input(z.object({
      stage: z.string().optional(),
      leadType: z.enum([...LEAD_TYPES, "none"]).optional(),
      source: z.string().optional(),
      search: z.string().optional(),
      limit: z.number().default(50),
      offset: z.number().default(0),
    }))
    .query(({ input }) => getLeads(input)),

  getById: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(({ input }) => getLeadById(input.id)),

  create: protectedProcedure
    .input(z.object({
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      email: z.string().email(),
      phone: z.string().optional(),
      source: z.string().optional(),
      campaign: z.string().optional(),
      landingPageId: z.number().optional(),
      leadType: z.enum(LEAD_TYPES).optional(),
      webinarId: z.number().optional(),
      smsConsent: z.boolean().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const id = await createLead({ ...input, stage: "new_lead" });
      await logActivity({
        leadId: id,
        userId: ctx.user.id,
        type: "system",
        title: "Lead created",
        content: `Lead created from ${input.source ?? "direct entry"}`,
      });
      // Fire SMS + email for new lead (fire-and-forget)
      sendLeadNotifications(id, "new_lead", ctx.user.id).catch(() => {});
      return { id };
    }),

  update: protectedProcedure
    .input(z.object({
      id: z.number(),
      firstName: z.string().optional(),
      lastName: z.string().optional(),
      email: z.string().email().optional(),
      phone: z.string().optional(),
      source: z.string().optional(),
      campaign: z.string().optional(),
      quickNote: z.string().optional(),
      leadType: z.enum(LEAD_TYPES).nullable().optional(),
      smsConsent: z.boolean().optional(),
      assignedTo: z.number().optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const { id, ...data } = input;
      await updateLead(id, data);
      await logActivity({ leadId: id, userId: ctx.user.id, type: "system", title: "Lead updated" });
      return { success: true };
    }),

  updateStage: protectedProcedure
    .input(z.object({ id: z.number(), stage: stageEnum }))
    .mutation(async ({ input, ctx }) => {
      const prev = await getLeadById(input.id);
      await updateLeadStage(input.id, input.stage);
      await logActivity({
        leadId: input.id,
        userId: ctx.user.id,
        type: "stage_change",
        title: `Stage changed to ${input.stage.replace(/_/g, " ")}`,
        content: `Previous stage: ${prev?.stage ?? "unknown"}`,
      });
      // Map stage names to SMS template triggers
      const stageToTrigger: Partial<Record<string, "consultation_booked" | "under_contract" | "deal_closed">> = {
        consultation_booked: "consultation_booked",
        under_contract: "under_contract",
        closed: "deal_closed",
      };
      const triggerKey = stageToTrigger[input.stage];
      if (triggerKey) {
        sendLeadNotifications(input.id, triggerKey, ctx.user.id).catch(() => {});
      }

      // Feed downstream outcomes back to Meta so its optimizer chases booked
      // consultations and closed loans, not just form fills.
      const stageToMetaEvent: Record<string, { event: string; useDealValue?: boolean }> = {
        consultation_booked: { event: "Schedule" },
        under_contract: { event: "SubmitApplication" },
        closed: { event: "Purchase", useDealValue: true },
      };
      const metaEvent = stageToMetaEvent[input.stage];
      if (metaEvent) {
        const lead = await getLeadById(input.id);
        const value = metaEvent.useDealValue && lead?.dealValue ? Number(lead.dealValue) : undefined;
        reportLeadConversion(input.id, metaEvent.event, { value }).catch(() => {});
      }

      // Sequences triggered by this stage.
      runTrigger("stage_change", input.id, input.stage).catch(() => {});

      return { success: true };
    }),

  addNote: protectedProcedure
    .input(z.object({ leadId: z.number(), content: z.string().min(1) }))
    .mutation(async ({ input, ctx }) => {
      await logActivity({
        leadId: input.leadId,
        userId: ctx.user.id,
        type: "note",
        title: "Note added",
        content: input.content,
      });
      return { success: true };
    }),

  getActivity: protectedProcedure
    .input(z.object({ leadId: z.number() }))
    .query(({ input }) => getActivityByLeadId(input.leadId)),

  getCommunications: protectedProcedure
    .input(z.object({ leadId: z.number() }))
    .query(({ input }) => getCommunicationsLog(input.leadId)),

  scoreWithLLM: protectedProcedure
    .input(z.object({ leadId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const lead = await getLeadById(input.leadId);
      if (!lead) throw new Error("Lead not found");
      const activity = await getActivityByLeadId(input.leadId);
      const prompt = `You are a real estate CRM lead scoring expert. Analyze this lead and return a JSON score.

Lead Data:
- Name: ${lead.firstName} ${lead.lastName}
- Email: ${lead.email}
- Phone: ${lead.phone ?? "not provided"}
- Source: ${lead.source ?? "unknown"}
- Campaign: ${lead.campaign ?? "unknown"}
- Pipeline Stage: ${lead.stage}
- Attendance Status: ${lead.attendanceStatus ?? "not registered"}
- SMS Consent: ${lead.smsConsent ? "yes" : "no"}
- Contact Opt-In: ${lead.contactOptIn ? "yes" : "no"}
- Deal Value: ${lead.dealValue ?? "none"}
- Consultation Booked: ${lead.consultationBookedAt ? "yes" : "no"}
- Activity Count: ${activity.length}
- Recent Activities: ${activity.slice(0, 5).map((a) => a.title).join(", ")}

Score the lead 0-100 based on engagement, intent signals, and pipeline progress. Return JSON: {"score": number, "reason": "brief explanation"}`;

      const response = await invokeLLM({
        messages: [{ role: "user", content: prompt }],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "lead_score",
            strict: true,
            schema: {
              type: "object",
              properties: {
                score: { type: "integer" },
                reason: { type: "string" },
              },
              required: ["score", "reason"],
              additionalProperties: false,
            },
          },
        },
      });
      const content = response.choices[0]?.message?.content;
      const parsed = typeof content === "string" ? JSON.parse(content) : content;
      const score = Math.min(100, Math.max(0, parsed.score));
      await updateLeadScore(input.leadId, score, parsed.reason);
      await logActivity({
        leadId: input.leadId,
        userId: ctx.user.id,
        type: "score_updated",
        title: `Lead score updated to ${score}/100`,
        content: parsed.reason,
      });
      return { score, reason: parsed.reason };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteLead(input.id);
      return { success: true };
    }),

  bulkDelete: protectedProcedure
    .input(z.object({ ids: z.array(z.number()).min(1) }))
    .mutation(async ({ input }) => {
      await deleteLeads(input.ids);
      return { success: true, count: input.ids.length };
    }),

  // Public endpoint for landing page form submissions
  captureFromLandingPage: publicProcedure
    .input(z.object({
      firstName: z.string().min(1),
      lastName: z.string().min(1),
      email: z.string().email(),
      phone: z.string().optional(),
      slug: z.string(),
      smsConsent: z.boolean().optional(),
      contactOptIn: z.boolean().optional(),
      webinarSessionId: z.number().optional(),
      /** The home a visitor asked about on a Home Filter Search page. */
      homeId: z.number().optional(),
      // Click parameters and Meta browser cookies gathered by the landing page.
      attribution: attributionInputSchema.optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      const page = await getLandingPageBySlug(input.slug);
      if (!page || !page.isActive) throw new Error("Landing page not found");
      if (!page.formEnabled) throw new Error("This page does not accept form submissions");
      if (!consentSatisfied(page as ConsentPage, input)) {
        throw new Error("Please tick the consent boxes and enter your phone number to continue");
      }
      const isSearch = page.purpose === "home_search" && !!page.basePageId;
      const home = isSearch && input.homeId ? await findSearchHome(page.basePageId!, input.homeId) : null;
      if (isSearch && input.homeId && !home) throw new Error("That home is no longer listed. Refresh the page to see current homes.");
      const askedAbout = home ? `${home.address}${home.mlsNumber ? ` (MLS# ${home.mlsNumber})` : ""}` : null;

      // Someone asking about a second home is the same lead, not a new one.
      const earlier = askedAbout ? await findLeadForPage(page.id, input.email) : null;
      if (earlier && askedAbout) {
        await logActivity({
          leadId: earlier.id,
          type: "system",
          title: `Also asked about ${askedAbout}`.slice(0, 250),
          content: [`Page: ${page.title}`, input.phone ? `Phone entered: ${input.phone}` : null].filter(Boolean).join("\n"),
        });
        alertAdminsOfLead({
          title: `${input.firstName} ${input.lastName} asked about another home`,
          lines: [`Asked about: ${askedAbout}`, input.phone ? `Phone: ${input.phone}` : null, `Email: ${input.email}`].filter(Boolean) as string[],
          path: `/leads/${earlier.id}`,
        }).catch(() => {});
        return { id: earlier.id, webinarId: null, joinUrl: undefined };
      }

      // Consent can only be given where the page actually asked for it.
      const smsConsent = page.smsConsentEnabled ? (input.smsConsent ?? false) : false;

      // Create the lead
      const id = await createLead({
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        phone: input.phone,
        source: page.sourceTag ?? "landing_page",
        campaign: page.campaignTag,
        landingPageId: page.id,
        webinarId: page.webinarId ?? undefined,
        webinarSessionId: input.webinarSessionId,
        smsConsent,
        contactOptIn: input.contactOptIn ?? false,
        stage: page.webinarId ? "registered" : "new_lead",
        attendanceStatus: page.webinarId ? "registered" : undefined,
      });

      await logActivity({
        leadId: id,
        type: "system",
        title: "Lead captured from landing page",
        content: `Captured via landing page: ${page.title}${askedAbout ? `\nAsked about: ${askedAbout}` : ""}`,
      });

      // ── Attribution, Conversions API and nurture enrollment ─────────────────
      // Stamped onto the lead before anything else runs, so the campaign is known
      // by the time reminders and notifications fire. Failures here are logged
      // inside trackCapturedLead — the lead itself is already saved.
      const attribution = normalizeAttribution(input.attribution, {
        ip: clientIpFromRequest(ctx.req as any),
        userAgent: ctx.req.headers["user-agent"] ?? null,
      });
      await trackCapturedLead({
        leadId: id,
        page: page as any,
        attribution,
        eventId: input.attribution?.eventId,
      }).catch((err) => {
        console.error("[Leads] Attribution tracking failed:", err);
      });

      // Sequences that fire on any new lead, regardless of campaign.
      runTrigger("lead_created", id).catch(() => {});

      // 10DLC: send opt-in confirmation SMS immediately when consent is given
      if (smsConsent && input.phone) {
        sendSmsOptInConfirmation(id, input.phone).catch(() => {});
      }

      // If linked to webinar, get join URL from session or webinar
      let joinUrl: string | undefined;
      if (page.webinarId) {
        const webinar = await getWebinarById(page.webinarId);
        joinUrl = webinar?.zoomJoinUrl ?? undefined;
        if (input.webinarSessionId) {
          const session = await getWebinarSessionById(input.webinarSessionId);
          if (session?.zoomJoinUrl) joinUrl = session.zoomJoinUrl;
        }
        if (joinUrl) {
          await updateLead(id, { zoomJoinUrl: joinUrl });
        }

        // Log webinar registration activity
        await logActivity({
          leadId: id,
          type: "webinar_registered",
          title: `Registered for webinar: ${webinar?.title ?? "Unknown"}`,
        });

        // Schedule email reminders for the webinar
        if (webinar) {
          // Resolve session date for placeholder
          let sessionDateStr = webinar.scheduledAt.toLocaleString("en-US", {
            month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
          });
          if (input.webinarSessionId) {
            const sess = await getWebinarSessionById(input.webinarSessionId);
            if (sess) {
              sessionDateStr = sess.sessionDate.toLocaleString("en-US", {
                month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
              });
            }
          }
          // Helper to resolve all placeholders in a template string
          // Supports both {{camelCase}} (legacy landing page style) and {{snake_case}} (SMS template style)
          const resolve = (tpl: string) => tpl
            .replace(/\{\{firstName\}\}|\{\{first_name\}\}/g, input.firstName)
            .replace(/\{\{lastName\}\}|\{\{last_name\}\}/g, input.lastName)
            .replace(/\{\{fullName\}\}|\{\{full_name\}\}/g, `${input.firstName} ${input.lastName}`)
            .replace(/\{\{webinarTitle\}\}|\{\{webinar_title\}\}/g, webinar.title)
            .replace(/\{\{joinUrl\}\}|\{\{webinar_link\}\}/g, joinUrl ?? "")
            .replace(/\{\{date\}\}|\{\{session_date\}\}/g, sessionDateStr);

          // Load all relevant SMS templates to use their bodies and admin-configured send offsets
          const [registeredTemplate, reminder24hTemplate, reminder1hTemplate, reminder10minTemplate, pageLogoUrls] = await Promise.all([
            getSmsTemplate("registered"),
            getSmsTemplate("reminder_24h"),
            getSmsTemplate("reminder_1h"),
            getSmsTemplate("reminder_10min"),
            getLandingPageLogos(page.id),
          ]);

          // Build a logo HTML block to prepend to confirmation emails
          const logoHtml = pageLogoUrls.length > 0
            ? `<div style="text-align:center;margin-bottom:16px;">${pageLogoUrls.map(url => `<img src="${url}" alt="" style="height:${(page as any).logoSize ?? 64}px;max-width:100%;object-fit:contain;" />`).join(" ")}</div>`
            : "";

          // Default offsets (in ms) — used if admin has not configured a custom offset
          const DEFAULT_OFFSETS: Record<string, number> = {
            reminder_24h: -24 * 60 * 60 * 1000,
            reminder_1h: -60 * 60 * 1000,
            reminder_10min: -10 * 60 * 1000,
          };

          const getOffset = (tmpl: { sendOffsetMinutes?: number | null } | null, key: string) => {
            if (tmpl?.sendOffsetMinutes != null) return tmpl.sendOffsetMinutes * 60 * 1000;
            return DEFAULT_OFFSETS[key] ?? 0;
          };

          const webinarTime = webinar.scheduledAt.getTime();
          const reminders = [
            { type: "registration_confirmation" as const, offset: 0, subject: resolve(registeredTemplate?.emailSubject || `You're registered for ${webinar.title}!`) },
            { type: "reminder_24h" as const, offset: getOffset(reminder24hTemplate, "reminder_24h"), subject: `Reminder: ${webinar.title}` },
            { type: "reminder_1h" as const, offset: getOffset(reminder1hTemplate, "reminder_1h"), subject: `Starting soon: ${webinar.title}` },
            { type: "reminder_10min" as const, offset: getOffset(reminder10minTemplate, "reminder_10min"), subject: `Starting soon: ${webinar.title}` },
          ];
          // SMS reminder templates (separate smsBody field)
          const smsReminderTemplates: Record<string, { smsBody?: string | null, sendOffsetMinutes?: number | null } | null> = {
            reminder_24h: reminder24hTemplate,
            reminder_1h: reminder1hTemplate,
            reminder_10min: reminder10minTemplate,
          };

          const nowMs = Date.now();
          for (const r of reminders) {
            const scheduledAt = r.type === "registration_confirmation"
              ? new Date()
              : new Date(webinarTime + r.offset);
            // Only schedule future reminders; skip past-due ones (e.g. 24h reminder when webinar < 24h away)
            // registration_confirmation always fires immediately regardless
            if (r.type !== "registration_confirmation" && scheduledAt.getTime() <= nowMs) {
              console.log(`[Leads] Skipping past-due ${r.type} reminder (scheduled: ${scheduledAt.toISOString()})`);
              continue;
            }
            if (scheduledAt > new Date() || r.type === "registration_confirmation") {
              // Schedule email reminder
              await createEmailReminder({
                leadId: id,
                webinarId: page.webinarId,
                type: r.type,
                scheduledAt,
                subject: r.subject,
                body: r.type === "registration_confirmation"
                  ? logoHtml + resolve(registeredTemplate?.body || `Thank you for registering for ${webinar.title}!`)
                  : `Join link: ${joinUrl ?? "TBD"}`,
                attachmentUrl: r.type === "registration_confirmation" ? (page.confirmationPdfUrl ?? undefined) : undefined,
              });

              // Schedule SMS reminder (only for reminder types, not registration_confirmation)
              if (r.type !== "registration_confirmation") {
                const smsTmpl = smsReminderTemplates[r.type];
                const smsBody = smsTmpl?.smsBody ? resolve(smsTmpl.smsBody) : null;
                if (smsBody) {
                  await createSmsReminder({
                    leadId: id,
                    webinarId: page.webinarId!,
                    type: r.type as "reminder_24h" | "reminder_1h" | "reminder_10min",
                    scheduledAt,
                    body: smsBody,
                  });
                }
              }
            }
          }
        }
      } else {
        // Non-webinar landing page: send confirmation email
        if (page.confirmationEmailSubject) {
          const resolveNonWebinar = (tpl: string) => tpl
            .replace(/\{\{firstName\}\}/g, input.firstName)
            .replace(/\{\{lastName\}\}/g, input.lastName)
            .replace(/\{\{fullName\}\}/g, `${input.firstName} ${input.lastName}`);
          const nonWebinarLogoUrls = await getLandingPageLogos(page.id);
          const nonWebinarLogoHtml = nonWebinarLogoUrls.length > 0
            ? `<div style="text-align:center;margin-bottom:16px;">${nonWebinarLogoUrls.map(url => `<img src="${url}" alt="" style="height:${(page as any).logoSize ?? 64}px;max-width:100%;object-fit:contain;" />`).join(" ")}</div>`
            : "";
          await createEmailReminder({
            leadId: id,
            webinarId: 0,
            type: "registration_confirmation",
            scheduledAt: new Date(),
            subject: resolveNonWebinar(page.confirmationEmailSubject),
            body: nonWebinarLogoHtml + plainTextToHtml(resolveNonWebinar(page.confirmationEmailBody ?? "Thank you for your interest!")),
            attachmentUrl: page.confirmationPdfUrl ?? undefined,
          });
        }
      }

      // Notify owner about new lead (Manus platform notification)
      try {
        await notifyOwner({
          title: "New Lead Captured",
          content: `${input.firstName} ${input.lastName} (${input.email}) signed up via ${page.title}`,
        });
      } catch (e) {
        // Non-critical, don't fail the capture
      }

      // Fire SMS + email for the lead (new_lead or registered trigger)
      const landingTrigger = page.webinarId ? "registered" : "new_lead";
      sendLeadNotifications(id, landingTrigger).catch(() => {});

      // Notify admins via SMS (fire-and-forget — never blocks the response)
      const adminSmsBody = [
        `New lead registered: ${input.firstName} ${input.lastName}`,
        input.phone ? `Phone: ${input.phone}` : null,
        `Email: ${input.email}`,
        `Source: ${page.title}`,
        askedAbout ? `Asked about: ${askedAbout}` : null,
      ].filter(Boolean).join(" | ");
      notifyAdminsBySms(adminSmsBody).catch(() => {/* silently ignore */});

      // Email + app push to admins (fire-and-forget)
      alertAdminsOfLead({
        title: `New lead: ${input.firstName} ${input.lastName}`,
        lines: [
          `Signed up on: ${page.title}`,
          askedAbout ? `Asked about: ${askedAbout}` : null,
          input.phone ? `Phone: ${input.phone}` : null,
          `Email: ${input.email}`,
        ].filter(Boolean) as string[],
        path: `/leads/${id}`,
      }).catch(() => {});

      return { id, webinarId: page.webinarId, joinUrl };
    }),
});
